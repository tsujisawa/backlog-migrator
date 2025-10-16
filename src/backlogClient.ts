import axios, { AxiosInstance, AxiosResponse } from 'axios';
import * as fs from 'fs';
import * as path from 'path';
import FormData from 'form-data';
import {
  BacklogIssue,
  BacklogComment,
  BacklogWiki,
  BacklogProject,
  BacklogAttachment,
} from './types';

export class BacklogClient {
  private client: AxiosInstance;
  private spaceUrl: string;
  private apiKey: string;

  constructor(spaceUrl: string, apiKey: string) {
    this.spaceUrl = spaceUrl.replace(/\/$/, ''); // 末尾のスラッシュを削除
    this.apiKey = apiKey;

    this.client = axios.create({
      baseURL: `${this.spaceUrl}/api/v2`,
      params: {
        apiKey: this.apiKey,
      },
      timeout: 30000,
    });
  }

  // プロジェクト情報を取得
  async getProject(projectKey: string): Promise<BacklogProject> {
    const response: AxiosResponse<BacklogProject> = await this.client.get(
      `/projects/${projectKey}`
    );
    return response.data;
  }

  // 課題一覧を取得
  async getIssues(projectId: number, count: number = 100, offset: number = 0): Promise<BacklogIssue[]> {
    const response: AxiosResponse<BacklogIssue[]> = await this.client.get('/issues', {
      params: {
        projectId: [projectId],
        count,
        offset,
        sort: 'created',
        order: 'asc',
      },
    });
    return response.data;
  }

  // 全課題を取得（ページネーション対応）
  async getAllIssues(projectId: number): Promise<BacklogIssue[]> {
    const allIssues: BacklogIssue[] = [];
    let offset = 0;
    const count = 100;

    while (true) {
      const issues = await this.getIssues(projectId, count, offset);
      if (issues.length === 0) break;

      allIssues.push(...issues);
      console.log(`取得済み課題数: ${allIssues.length}`);

      if (issues.length < count) break;
      offset += count;

      // APIレート制限を考慮して少し待つ
      await this.sleep(500);
    }

    return allIssues;
  }

  // 課題の詳細を取得
  async getIssue(issueIdOrKey: string | number): Promise<BacklogIssue> {
    const response: AxiosResponse<BacklogIssue> = await this.client.get(
      `/issues/${issueIdOrKey}`
    );
    return response.data;
  }

  // 課題のコメントを取得
  async getIssueComments(issueIdOrKey: string | number): Promise<BacklogComment[]> {
    const response: AxiosResponse<BacklogComment[]> = await this.client.get(
      `/issues/${issueIdOrKey}/comments`,
      {
        params: {
          count: 100,
          order: 'asc',
        },
      }
    );
    return response.data;
  }

  // コメントの詳細を取得（添付ファイル情報を含む）
  async getIssueComment(issueIdOrKey: string | number, commentId: number): Promise<BacklogComment> {
    const response: AxiosResponse<BacklogComment> = await this.client.get(
      `/issues/${issueIdOrKey}/comments/${commentId}`
    );
    return response.data;
  }

  // 課題を作成
  async createIssue(params: {
    projectId: number;
    summary: string;
    issueTypeId: number;
    priorityId: number;
    description?: string;
    startDate?: string;
    dueDate?: string;
    estimatedHours?: number;
    actualHours?: number;
    assigneeId?: number;
    categoryId?: number[];
    versionId?: number[];
    milestoneId?: number[];
    parentIssueId?: number;
  }): Promise<BacklogIssue> {
    const response: AxiosResponse<BacklogIssue> = await this.client.post('/issues', params);
    return response.data;
  }

  // 課題の状態を更新
  async updateIssueStatus(issueIdOrKey: string | number, statusId: number): Promise<BacklogIssue> {
    const response: AxiosResponse<BacklogIssue> = await this.client.patch(
      `/issues/${issueIdOrKey}`,
      {
        statusId,
      }
    );
    return response.data;
  }

  // コメントを追加
  async addComment(issueIdOrKey: string | number, content: string, attachmentIds?: number[]): Promise<BacklogComment> {
    const params: any = { content };
    if (attachmentIds && attachmentIds.length > 0) {
      params.attachmentId = attachmentIds;
    }

    const response: AxiosResponse<BacklogComment> = await this.client.post(
      `/issues/${issueIdOrKey}/comments`,
      params
    );
    return response.data;
  }

  // Wiki一覧を取得
  async getWikis(projectIdOrKey: string | number): Promise<BacklogWiki[]> {
    const response: AxiosResponse<BacklogWiki[]> = await this.client.get(
      `/wikis`,
      {
        params: {
          projectIdOrKey,
        },
      }
    );
    return response.data;
  }

  // Wikiの詳細を取得
  async getWiki(wikiId: number): Promise<BacklogWiki> {
    const response: AxiosResponse<BacklogWiki> = await this.client.get(`/wikis/${wikiId}`);
    return response.data;
  }

  // Wikiを作成
  async createWiki(params: {
    projectId: number;
    name: string;
    content: string;
  }): Promise<BacklogWiki> {
    const response: AxiosResponse<BacklogWiki> = await this.client.post('/wikis', params);
    return response.data;
  }

  // 添付ファイルをダウンロード
  async downloadAttachment(attachmentId: number, filename: string, downloadDir: string, issueIdOrKey?: string | number): Promise<string> {
    // Backlog API v2の正式なエンドポイントを使用
    // /api/v2/issues/{issueIdOrKey}/attachments/{attachmentId}
    let downloadUrl: string;

    if (issueIdOrKey) {
      // 課題IDが分かる場合は正式なAPIエンドポイントを使用
      downloadUrl = `${this.spaceUrl}/api/v2/issues/${issueIdOrKey}/attachments/${attachmentId}?apiKey=${this.apiKey}`;
    } else {
      // 課題IDが不明な場合は従来の方法（サムネイルになる可能性あり）
      downloadUrl = `${this.spaceUrl}/downloadAttachment/${attachmentId}/${encodeURIComponent(filename)}?apiKey=${this.apiKey}`;
    }

    const response = await axios.get(downloadUrl, {
      responseType: 'arraybuffer',
      timeout: 60000, // 大きいファイルのため60秒に延長
    });

    // ダウンロードディレクトリが存在しない場合は作成
    if (!fs.existsSync(downloadDir)) {
      fs.mkdirSync(downloadDir, { recursive: true });
    }

    const filepath = path.join(downloadDir, filename);
    fs.writeFileSync(filepath, response.data);

    // ダウンロードしたファイルサイズをログ出力
    const fileStats = fs.statSync(filepath);
    console.log(`    💾 ダウンロード完了: ${filename} (${fileStats.size} bytes)`);

    return filepath;
  }

  // ファイルを添付（課題）
  async attachFileToIssue(issueIdOrKey: string | number, filepath: string): Promise<BacklogIssue> {
    // まずファイルをアップロード
    const attachment = await this.uploadAttachment(filepath);

    // 課題を更新して添付ファイルを追加
    const response: AxiosResponse<BacklogIssue> = await this.client.patch(
      `/issues/${issueIdOrKey}`,
      {
        attachmentId: [attachment.id],
      }
    );

    return response.data;
  }

  // ファイルをアップロード
  async uploadAttachment(filepath: string): Promise<BacklogAttachment> {
    const formData = new FormData();
    const filename = path.basename(filepath);

    // ファイル情報をログ出力
    const fileStats = fs.statSync(filepath);
    console.log(`    📊 アップロード前: ${filename} (${fileStats.size} bytes)`);

    // ファイルストリームを使用して添付
    formData.append('file', fs.createReadStream(filepath), filename);

    const response: AxiosResponse<BacklogAttachment> = await this.client.post(
      '/space/attachment',
      formData,
      {
        headers: {
          ...formData.getHeaders(),
        },
      }
    );

    console.log(`    ✓ アップロード完了: ${response.data.name} (${response.data.size} bytes)`);

    return response.data;
  }

  // プロジェクトの課題種別を取得
  async getIssueTypes(projectIdOrKey: string | number): Promise<any[]> {
    const response = await this.client.get(`/projects/${projectIdOrKey}/issueTypes`);
    return response.data;
  }

  // プロジェクトの優先度を取得
  async getPriorities(): Promise<any[]> {
    const response = await this.client.get('/priorities');
    return response.data;
  }

  // プロジェクトのカテゴリを取得
  async getCategories(projectIdOrKey: string | number): Promise<any[]> {
    const response = await this.client.get(`/projects/${projectIdOrKey}/categories`);
    return response.data;
  }

  // プロジェクトのバージョンを取得
  async getVersions(projectIdOrKey: string | number): Promise<any[]> {
    const response = await this.client.get(`/projects/${projectIdOrKey}/versions`);
    return response.data;
  }

  // プロジェクトのマイルストーンを取得
  async getMilestones(projectIdOrKey: string | number): Promise<any[]> {
    return this.getVersions(projectIdOrKey); // Backlogではマイルストーンとバージョンは同じ
  }

  // プロジェクトメンバーを取得
  async getProjectUsers(projectIdOrKey: string | number): Promise<any[]> {
    const response = await this.client.get(`/projects/${projectIdOrKey}/users`);
    return response.data;
  }

  // ユーザー一覧を取得
  async getUsers(): Promise<any[]> {
    const response = await this.client.get('/users');
    return response.data;
  }

  // プロジェクトの状態を取得
  async getStatuses(projectIdOrKey: string | number): Promise<any[]> {
    const response = await this.client.get(`/projects/${projectIdOrKey}/statuses`);
    return response.data;
  }

  // スリープ用ヘルパー
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
