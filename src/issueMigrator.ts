import { BacklogClient } from './backlogClient';
import { BacklogIssue, BacklogComment, MigrationResult } from './types';
import { ErrorLogger } from './errorLogger';
import * as fs from 'fs';
import * as path from 'path';

export class IssueMigrator {
  private sourceClient: BacklogClient;
  private targetClient: BacklogClient;
  private downloadDir: string;
  private issueMapping: Map<number, number>; // 元の課題ID -> 新しい課題ID
  private dryRun: boolean;
  private backlogSpaceUrl: string;
  private sourceProjectKey: string;
  private errorLogger: ErrorLogger;

  constructor(
    sourceClient: BacklogClient,
    targetClient: BacklogClient,
    backlogSpaceUrl: string,
    sourceProjectKey: string,
    errorLogger: ErrorLogger,
    dryRun: boolean = false
  ) {
    this.sourceClient = sourceClient;
    this.targetClient = targetClient;
    this.backlogSpaceUrl = backlogSpaceUrl.replace(/\/$/, ''); // 末尾のスラッシュを削除
    this.sourceProjectKey = sourceProjectKey;
    this.errorLogger = errorLogger;
    this.downloadDir = path.join(process.cwd(), 'downloads');
    this.issueMapping = new Map();
    this.dryRun = dryRun;

    // ダウンロードディレクトリを作成
    if (!fs.existsSync(this.downloadDir)) {
      fs.mkdirSync(this.downloadDir, { recursive: true });
    }
  }

  // 課題を移行
  async migrateIssue(
    issue: BacklogIssue,
    targetProjectId: number,
    issueTypeMap: Map<string, number>,
    priorityMap: Map<string, number>,
    statusMap: Map<string, number>,
    categoryMap: Map<string, number>,
    versionMap: Map<string, number>,
    userMap: Map<string, number>,
    migrateComments: boolean = true,
    migrateAttachments: boolean = true
  ): Promise<MigrationResult> {
    try {
      console.log(`\n課題を移行中: ${issue.issueKey} - ${issue.summary}`);

      // 課題種別のマッピング
      const targetIssueTypeId = issueTypeMap.get(issue.issueType.name);
      if (!targetIssueTypeId) {
        throw new Error(`課題種別 "${issue.issueType.name}" が移行先に存在しません`);
      }

      // 優先度のマッピング
      const targetPriorityId = priorityMap.get(issue.priority.name);
      if (!targetPriorityId) {
        throw new Error(`優先度 "${issue.priority.name}" が移行先に存在しません`);
      }

      // 状態のマッピング
      const targetStatusId = statusMap.get(issue.status.name);
      if (!targetStatusId) {
        throw new Error(`状態 "${issue.status.name}" が移行先に存在しません`);
      }

      // 説明文を構築（元の課題情報を含める）
      let description = issue.description || '';

      // 元の課題URLを構築
      const issueUrl = `${this.backlogSpaceUrl}/view/${issue.issueKey}`;

      // 元の課題情報を最後に追加
      const today = new Date().toISOString().split('T')[0].replace(/-/g, '/');
      description += `\n\n========== ${today} ==========\n`;
      description += `${this.sourceProjectKey}からの移行により当時作成者・更新者・担当者は下記\n\n`;
      description += `元の課題: ${issue.issueKey}\n`;
      description += `元の課題URL: ${issueUrl}\n`;
      description += `作成日時: ${this.formatDateTime(issue.created)}\n`;
      if (issue.updated) {
        description += `更新日時: ${this.formatDateTime(issue.updated)}\n`;
      }
      description += `担当者: ${issue.assignee ? issue.assignee.name : 'なし'}\n`;
      description += `作成者: ${issue.createdUser.name}\n`;
      if (issue.updatedUser) {
        description += `更新者: ${issue.updatedUser.name}\n`;
      }

      // 添付ファイル情報を追加
      if (issue.attachments.length > 0) {
        description += `\n【添付ファイル (${issue.attachments.length}件)】\n`;
        for (const attachment of issue.attachments) {
          description += `  - ${attachment.name} (作成者: ${attachment.createdUser.name})\n`;
        }
      }

      description += `==============================`;

      // カテゴリのマッピング
      const targetCategoryIds: number[] = [];
      for (const category of issue.category) {
        const targetCategoryId = categoryMap.get(category.name);
        if (targetCategoryId) {
          targetCategoryIds.push(targetCategoryId);
        }
      }

      // バージョンのマッピング
      const targetVersionIds: number[] = [];
      for (const version of issue.versions) {
        const targetVersionId = versionMap.get(version.name);
        if (targetVersionId) {
          targetVersionIds.push(targetVersionId);
        }
      }

      // マイルストーンのマッピング
      const targetMilestoneIds: number[] = [];
      for (const milestone of issue.milestone) {
        const targetMilestoneId = versionMap.get(milestone.name); // BacklogではマイルストーンもVersionsと同じ
        if (targetMilestoneId) {
          targetMilestoneIds.push(targetMilestoneId);
        }
      }

      // 担当者のマッピング
      let targetAssigneeId: number | undefined;
      if (issue.assignee) {
        targetAssigneeId = userMap.get(issue.assignee.userId);
      }

      // 課題作成パラメータ
      const createParams: any = {
        projectId: targetProjectId,
        summary: issue.summary,
        issueTypeId: targetIssueTypeId,
        priorityId: targetPriorityId,
        description,
      };

      // オプションパラメータを追加
      if (issue.startDate) createParams.startDate = this.formatDate(issue.startDate);
      if (issue.dueDate) createParams.dueDate = this.formatDate(issue.dueDate);
      if (issue.estimatedHours) createParams.estimatedHours = issue.estimatedHours;
      if (issue.actualHours) createParams.actualHours = issue.actualHours;
      if (targetAssigneeId) createParams.assigneeId = targetAssigneeId;
      if (targetCategoryIds.length > 0) createParams.categoryId = targetCategoryIds;
      if (targetVersionIds.length > 0) createParams.versionId = targetVersionIds;
      if (targetMilestoneIds.length > 0) createParams.milestoneId = targetMilestoneIds;

      // 親課題の設定（すでに移行済みの場合のみ）
      if (issue.parentIssueId) {
        const targetParentId = this.issueMapping.get(issue.parentIssueId);
        if (targetParentId) {
          createParams.parentIssueId = targetParentId;
        }
      }

      // 課題の添付ファイルを事前にアップロード
      const uploadedAttachmentIds: number[] = [];
      if (migrateAttachments && issue.attachments.length > 0 && !this.dryRun) {
        console.log(`  課題の添付ファイルをアップロード中... (${issue.attachments.length}件)`);
        for (const attachment of issue.attachments) {
          try {
            // ファイルをダウンロード（課題IDを渡す）
            const issueDir = path.join(this.downloadDir, `issue_${issue.id}`);
            const filepath = await this.sourceClient.downloadAttachment(
              attachment.id,
              attachment.name,
              issueDir,
              issue.id  // 課題IDを渡す
            );

            // ファイルをアップロード（IDのみ取得）
            const uploadedAttachment = await this.targetClient.uploadAttachment(filepath);
            uploadedAttachmentIds.push(uploadedAttachment.id);
            console.log(`  ✓ アップロード準備: ${attachment.name}`);
          } catch (error: any) {
            console.error(`  ✗ 添付ファイル移行失敗: ${attachment.name}`, error.message);
            if (error.response && error.response.data) {
              console.error(`    詳細:`, JSON.stringify(error.response.data, null, 2));
            }

            // エラーログに記録
            this.errorLogger.addAttachmentError({
              issueKey: issue.issueKey,
              issueId: issue.id,
              attachmentId: attachment.id,
              filename: attachment.name,
              error: error.message,
            });
          }
        }
      }

      // 添付ファイルIDを課題作成パラメータに追加
      if (uploadedAttachmentIds.length > 0) {
        createParams.attachmentId = uploadedAttachmentIds;
      }

      if (this.dryRun) {
        console.log(`[DRY RUN] 課題作成: ${JSON.stringify(createParams, null, 2)}`);

        // ドライランでも添付ファイルとコメントの情報を出力
        if (migrateAttachments && issue.attachments.length > 0) {
          console.log(`  [DRY RUN] 添付ファイル: ${issue.attachments.length}件`);
          for (const attachment of issue.attachments) {
            console.log(`    - ${attachment.name}`);
          }
        }

        if (migrateComments) {
          await this.migrateComments(issue.id, -1);
        }

        return {
          success: true,
          sourceId: issue.id,
          targetId: -1, // ドライランではダミーID
        };
      }

      // 課題を作成（添付ファイル付き）
      const newIssue = await this.targetClient.createIssue(createParams);
      console.log(`✓ 課題作成成功: ${newIssue.issueKey}${uploadedAttachmentIds.length > 0 ? ` (添付ファイル: ${uploadedAttachmentIds.length}件)` : ''}`);

      // 課題IDのマッピングを記録
      this.issueMapping.set(issue.id, newIssue.id);

      // 状態を更新（課題作成時には状態を指定できないため、作成後に更新）
      if (targetStatusId !== newIssue.status.id) {
        await this.targetClient.updateIssueStatus(newIssue.id, targetStatusId);
        console.log(`✓ 状態を更新: ${issue.status.name}`);
      }

      // コメントを移行
      if (migrateComments) {
        await this.migrateComments(issue.id, newIssue.id);
      }

      return {
        success: true,
        sourceId: issue.id,
        targetId: newIssue.id,
      };
    } catch (error: any) {
      console.error(`✗ 課題移行失敗: ${issue.issueKey}`, error.message);
      if (error.response && error.response.data) {
        console.error(`  詳細:`, JSON.stringify(error.response.data, null, 2));
      }

      // エラーログに記録
      this.errorLogger.addIssueError({
        issueKey: issue.issueKey,
        issueId: issue.id,
        summary: issue.summary,
        error: error.message,
      });

      return {
        success: false,
        sourceId: issue.id,
        error: error.message,
      };
    }
  }

  // コメントを移行
  private async migrateComments(sourceIssueId: number, targetIssueId: number): Promise<void> {
    try {
      const comments = await this.sourceClient.getIssueComments(sourceIssueId);
      console.log(`  コメントを移行中... (${comments.length}件)`);

      for (const comment of comments) {
        try {
          // コメントの詳細を取得（添付ファイル情報を含む）
          const commentDetail = await this.sourceClient.getIssueComment(sourceIssueId, comment.id);

          // changeLogの中の情報を確認
          const attachmentsFromChangeLog: any[] = [];
          const changeLogEntries: string[] = [];

          if (commentDetail.changeLog) {
            for (const change of commentDetail.changeLog) {
              // 添付ファイル情報
              if (change.attachmentInfo) {
                attachmentsFromChangeLog.push(change.attachmentInfo);
              }

              // その他の変更履歴
              if (change.field) {
                const fieldName = this.getFieldName(change.field);
                const originalValue = change.originalValue || '(未設定)';
                const newValue = change.newValue || '(未設定)';
                changeLogEntries.push(`  - ${fieldName}: ${originalValue} → ${newValue}`);
              }
            }
          }

          // コメント内容を構築（作成者情報を含める）
          let content = `==============================\n`;
          content += `${this.sourceProjectKey}からの移行により当時コメント\n`;
          content += `コメント日時: ${this.formatDateTime(commentDetail.created)}\n`;
          content += `コメント作成者: ${commentDetail.createdUser.name}\n`;

          // 変更履歴を追加
          if (changeLogEntries.length > 0) {
            content += `【変更内容】\n`;
            content += changeLogEntries.join('\n') + '\n';
          }

          // changeLogから「このコメント時に追加されたファイル」の情報を追加
          if (attachmentsFromChangeLog.length > 0) {
            content += `【このコメント時に追加されたファイル (${attachmentsFromChangeLog.length}件)】\n`;
            for (const attachmentInfo of attachmentsFromChangeLog) {
              content += `  - ${attachmentInfo.name}\n`;
            }
          }

          content += `==============================\n\n`;
          content += commentDetail.content || '(コメントなし)';

          if (this.dryRun) {
            console.log(`  [DRY RUN] コメント: ${content.substring(0, 50)}...`);
            if (attachmentsFromChangeLog.length > 0) {
              console.log(`    [DRY RUN] このコメント時に追加されたファイル: ${attachmentsFromChangeLog.length}件`);
            }
            continue;
          }

          // コメントを追加（添付ファイルは課題本体に既に含まれているので、コメントには添付しない）
          await this.targetClient.addComment(targetIssueId, content);
          console.log(`  ✓ コメント追加成功`);

          // APIレート制限を考慮（詳細取得APIを使うため少し長めに待つ）
          await this.sleep(500);
        } catch (error: any) {
          console.error(`  ✗ コメント追加失敗`, error.message);
        }
      }
    } catch (error: any) {
      console.error(`  ✗ コメント取得失敗`, error.message);
    }
  }

  // マッピング情報を取得
  getIssueMapping(): Map<number, number> {
    return this.issueMapping;
  }

  // 日付フォーマット用ヘルパー (yyyy-MM-dd 形式に変換)
  private formatDate(dateString: string): string {
    // ISO8601形式 (2022-04-28T00:00:00Z) を yyyy-MM-dd に変換
    return dateString.split('T')[0];
  }

  // 日時フォーマット用ヘルパー (yyyy/MM/dd HH:mm:ss 形式に変換)
  private formatDateTime(dateString: string): string {
    // ISO8601形式 (2022-04-28T12:34:56Z) を yyyy/MM/dd HH:mm:ss に変換
    const date = new Date(dateString);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const seconds = String(date.getSeconds()).padStart(2, '0');
    return `${year}/${month}/${day} ${hours}:${minutes}:${seconds}`;
  }

  // フィールド名を日本語に変換
  private getFieldName(field: string): string {
    const fieldNames: { [key: string]: string } = {
      summary: '件名',
      description: '説明',
      status: '状態',
      assigner: '担当者',
      priority: '優先度',
      issueType: '種別',
      category: 'カテゴリ',
      version: '発生バージョン',
      milestone: 'マイルストーン',
      startDate: '開始日',
      dueDate: '期限日',
      estimatedHours: '予定時間',
      actualHours: '実績時間',
      parentIssue: '親課題',
      customField: 'カスタム属性',
    };
    return fieldNames[field] || field;
  }

  // スリープ用ヘルパー
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
