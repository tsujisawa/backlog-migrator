import { BacklogClient } from './backlogClient';
import { BacklogWiki, MigrationResult } from './types';
import * as fs from 'fs';
import * as path from 'path';

export class WikiMigrator {
  private sourceClient: BacklogClient;
  private targetClient: BacklogClient;
  private downloadDir: string;
  private dryRun: boolean;
  private sourceProjectKey: string;

  constructor(
    sourceClient: BacklogClient,
    targetClient: BacklogClient,
    sourceProjectKey: string,
    dryRun: boolean = false
  ) {
    this.sourceClient = sourceClient;
    this.targetClient = targetClient;
    this.sourceProjectKey = sourceProjectKey;
    this.downloadDir = path.join(process.cwd(), 'downloads', 'wiki');
    this.dryRun = dryRun;

    // ダウンロードディレクトリを作成
    if (!fs.existsSync(this.downloadDir)) {
      fs.mkdirSync(this.downloadDir, { recursive: true });
    }
  }

  // Wikiを移行
  async migrateWiki(
    wiki: BacklogWiki,
    targetProjectId: number,
    migrateAttachments: boolean = true
  ): Promise<MigrationResult> {
    try {
      console.log(`\nWikiを移行中: ${wiki.name}`);

      // Wiki詳細を取得（contentを含む完全な情報）
      const fullWiki = await this.sourceClient.getWiki(wiki.id);

      // コンテンツを構築（元の情報を含める）
      let content = fullWiki.content || '';

      // 元のWiki情報を最後に追加
      const today = new Date().toISOString().split('T')[0].replace(/-/g, '/');
      content += `\n\n========== ${today} ==========\n`;
      content += `${this.sourceProjectKey}からの移行により当時作成者・更新者は下記\n\n`;
      content += `作成日時: ${this.formatDateTime(fullWiki.created)}\n`;
      if (fullWiki.updated) {
        content += `更新日時: ${this.formatDateTime(fullWiki.updated)}\n`;
      }
      content += `作成者: ${fullWiki.createdUser.name}\n`;
      if (fullWiki.updatedUser) {
        content += `更新者: ${fullWiki.updatedUser.name}\n`;
      }
      content += `==============================`;

      const createParams = {
        projectId: targetProjectId,
        name: fullWiki.name,
        content,
      };

      if (this.dryRun) {
        console.log(`[DRY RUN] Wiki作成: ${JSON.stringify(createParams, null, 2)}`);
        return {
          success: true,
          sourceId: fullWiki.id,
          targetId: -1,
        };
      }

      // Wikiを作成
      const newWiki = await this.targetClient.createWiki(createParams);
      console.log(`✓ Wiki作成成功: ${newWiki.name} (ID: ${newWiki.id})`);

      // 添付ファイルを移行（実装は課題の添付ファイルと同様）
      if (migrateAttachments && fullWiki.attachments.length > 0) {
        await this.migrateWikiAttachments(fullWiki, newWiki.id);
      }

      return {
        success: true,
        sourceId: fullWiki.id,
        targetId: newWiki.id,
      };
    } catch (error: any) {
      console.error(`✗ Wiki移行失敗: ${wiki.name}`, error.message);
      return {
        success: false,
        sourceId: wiki.id,
        error: error.message,
      };
    }
  }

  // Wiki添付ファイルを移行
  private async migrateWikiAttachments(sourceWiki: BacklogWiki, targetWikiId: number): Promise<void> {
    console.log(`  Wiki添付ファイルを移行中... (${sourceWiki.attachments.length}件)`);

    for (const attachment of sourceWiki.attachments) {
      try {
        if (this.dryRun) {
          console.log(`  [DRY RUN] Wiki添付ファイル: ${attachment.name}`);
          continue;
        }

        // ファイルをダウンロード
        const wikiDir = path.join(this.downloadDir, `wiki_${sourceWiki.id}`);
        const filepath = await this.sourceClient.downloadAttachment(
          attachment.id,
          attachment.name,
          wikiDir
        );
        console.log(`  ✓ ダウンロード: ${attachment.name}`);

        // Wikiへのファイル添付はAPIの制限により、
        // Wiki更新時にattachmentIdを指定する必要があります
        // ここでは一旦ファイルをアップロードのみ行います
        const uploadedFile = await this.targetClient.uploadAttachment(filepath);
        console.log(`  ✓ アップロード: ${attachment.name} (ID: ${uploadedFile.id})`);

        // 実際にWikiに添付するには、Wikiの更新APIを使う必要があります
        // 注意: BacklogのAPI仕様上、Wikiへの添付ファイル追加は制限があります
        console.log(`  ⚠ Wiki添付ファイルは手動で添付する必要がある場合があります`);
      } catch (error: any) {
        console.error(`  ✗ Wiki添付ファイル移行失敗: ${attachment.name}`, error.message);
      }
    }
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

  // スリープ用ヘルパー
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
