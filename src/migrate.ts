import { BacklogClient } from './backlogClient';
import { IssueMigrator } from './issueMigrator';
import { WikiMigrator } from './wikiMigrator';
import { ErrorLogger } from './errorLogger';
import { config, IssueFilter } from './config';
import { MigrationStats, BacklogIssue } from './types';

async function main() {
  console.log('='.repeat(60));
  console.log('Backlog プロジェクト移行ツール');
  console.log('='.repeat(60));
  console.log(`移行元: ${config.sourceProjectKey}`);
  console.log(`移行先: ${config.targetProjectKey}`);
  console.log(`ドライランモード: ${config.dryRun ? 'ON' : 'OFF'}`);
  console.log('='.repeat(60));

  // Backlogクライアントを初期化（移行元・移行先は同じスペース）
  const client = new BacklogClient(config.backlogSpaceUrl, config.backlogApiKey);

  // エラーロガーを初期化
  const errorLogger = new ErrorLogger();

  try {
    // プロジェクト情報を取得
    console.log('\n[1] プロジェクト情報を取得中...');
    const sourceProject = await client.getProject(config.sourceProjectKey);
    const targetProject = await client.getProject(config.targetProjectKey);
    console.log(`✓ 移行元プロジェクト: ${sourceProject.name} (ID: ${sourceProject.id})`);
    console.log(`✓ 移行先プロジェクト: ${targetProject.name} (ID: ${targetProject.id})`);

    // 統計情報
    const stats: MigrationStats = {
      issuesMigrated: 0,
      issuesFailed: 0,
      wikisMigrated: 0,
      wikisFailed: 0,
      attachmentsMigrated: 0,
      attachmentsFailed: 0,
      commentsMigrated: 0,
      commentsFailed: 0,
    };

    // 課題を移行
    if (config.migrateIssues) {
      console.log('\n[2] 課題を移行中...');

      // 移行先プロジェクトのメタデータを取得
      console.log('  移行先プロジェクトのメタデータを取得中...');
      const [targetIssueTypes, targetPriorities, targetCategories, targetVersions, targetUsers, targetStatuses] =
        await Promise.all([
          client.getIssueTypes(targetProject.id),
          client.getPriorities(),
          client.getCategories(targetProject.id),
          client.getVersions(targetProject.id),
          client.getProjectUsers(targetProject.id),
          client.getStatuses(targetProject.id),
        ]);

      // マッピングを作成
      const issueTypeMap = new Map(targetIssueTypes.map((t: any) => [t.name, t.id]));
      const priorityMap = new Map(targetPriorities.map((p: any) => [p.name, p.id]));
      const categoryMap = new Map(targetCategories.map((c: any) => [c.name, c.id]));
      const versionMap = new Map(targetVersions.map((v: any) => [v.name, v.id]));
      const userMap = new Map(targetUsers.map((u: any) => [u.userId, u.id]));
      const statusMap = new Map(targetStatuses.map((s: any) => [s.name, s.id]));

      console.log(`  ✓ 課題種別: ${issueTypeMap.size}件`);
      console.log(`  ✓ 優先度: ${priorityMap.size}件`);
      console.log(`  ✓ カテゴリ: ${categoryMap.size}件`);
      console.log(`  ✓ バージョン/マイルストーン: ${versionMap.size}件`);
      console.log(`  ✓ ユーザー: ${userMap.size}件`);
      console.log(`  ✓ 状態: ${statusMap.size}件`);

      // 移行元の課題を取得
      console.log('  移行元の課題を取得中...');
      let sourceIssues = await client.getAllIssues(sourceProject.id);
      console.log(`  ✓ 全課題数: ${sourceIssues.length}件`);

      // フィルタリング適用
      const originalCount = sourceIssues.length;
      sourceIssues = applyIssueFilter(sourceIssues, config.issueFilter, config.sourceProjectKey);

      if (originalCount !== sourceIssues.length) {
        console.log(`  ✓ フィルタリング後: ${sourceIssues.length}件 (${originalCount - sourceIssues.length}件除外)`);
      }

      // IssueMigratorを初期化
      const issueMigrator = new IssueMigrator(
        client,
        client,
        config.backlogSpaceUrl,
        config.sourceProjectKey,
        errorLogger,
        config.dryRun
      );

      // 課題を1件ずつ移行
      for (const issue of sourceIssues) {
        const result = await issueMigrator.migrateIssue(
          issue,
          targetProject.id,
          issueTypeMap,
          priorityMap,
          statusMap,
          categoryMap,
          versionMap,
          userMap,
          config.migrateComments,
          config.migrateAttachments
        );

        if (result.success) {
          stats.issuesMigrated++;
        } else {
          stats.issuesFailed++;
        }

        // APIレート制限を考慮
        await sleep(1000);
      }

      console.log(`\n✓ 課題移行完了: 成功 ${stats.issuesMigrated}件 / 失敗 ${stats.issuesFailed}件`);
    }

    // Wikiを移行
    if (config.migrateWiki) {
      console.log('\n[3] Wikiを移行中...');

      // 移行元のWikiを取得
      const sourceWikis = await client.getWikis(sourceProject.id);
      console.log(`  ✓ Wiki数: ${sourceWikis.length}件`);

      // WikiMigratorを初期化
      const wikiMigrator = new WikiMigrator(
        client,
        client,
        config.sourceProjectKey,
        config.dryRun
      );

      // Wikiを1件ずつ移行
      for (const wiki of sourceWikis) {
        const result = await wikiMigrator.migrateWiki(
          wiki,
          targetProject.id,
          config.migrateAttachments
        );

        if (result.success) {
          stats.wikisMigrated++;
        } else {
          stats.wikisFailed++;
        }

        // APIレート制限を考慮
        await sleep(1000);
      }

      console.log(`\n✓ Wiki移行完了: 成功 ${stats.wikisMigrated}件 / 失敗 ${stats.wikisFailed}件`);
    }

    // 最終結果を表示
    console.log('\n' + '='.repeat(60));
    console.log('移行完了');
    console.log('='.repeat(60));
    console.log(`課題: ${stats.issuesMigrated}件成功 / ${stats.issuesFailed}件失敗`);
    console.log(`Wiki: ${stats.wikisMigrated}件成功 / ${stats.wikisFailed}件失敗`);
    console.log('='.repeat(60));

    // エラーログを出力
    errorLogger.writeErrorLog();

    if (config.dryRun) {
      console.log('\n⚠️  ドライランモードで実行されました。実際のデータは移行されていません。');
      console.log('実際に移行する場合は、.envファイルで DRY_RUN=false に設定してください。');
    }
  } catch (error: any) {
    console.error('\n❌ エラーが発生しました:', error.message);
    if (error.response) {
      console.error('レスポンスデータ:', error.response.data);
    }
    process.exit(1);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// 課題をフィルタリング
function applyIssueFilter(issues: BacklogIssue[], filter: IssueFilter, projectKey: string): BacklogIssue[] {
  let filteredIssues = issues;

  // 特定の課題キーリストでフィルタ
  if (filter.issueKeys && filter.issueKeys.length > 0) {
    filteredIssues = filteredIssues.filter(issue => filter.issueKeys!.includes(issue.issueKey));
    console.log(`  フィルタ適用: 指定された課題キーのみ (${filter.issueKeys.length}件指定)`);
  }

  // 課題番号の範囲でフィルタ
  if (filter.issueKeyFrom || filter.issueKeyTo) {
    const fromNum = filter.issueKeyFrom ? extractIssueNumber(filter.issueKeyFrom, projectKey) : 0;
    const toNum = filter.issueKeyTo ? extractIssueNumber(filter.issueKeyTo, projectKey) : Infinity;

    filteredIssues = filteredIssues.filter(issue => {
      const issueNum = extractIssueNumber(issue.issueKey, projectKey);
      return issueNum >= fromNum && issueNum <= toNum;
    });

    console.log(`  フィルタ適用: 課題番号 ${filter.issueKeyFrom || '先頭'} ～ ${filter.issueKeyTo || '末尾'}`);
  }

  // 作成日時でフィルタ
  if (filter.createdSince) {
    const sinceDate = new Date(filter.createdSince);
    filteredIssues = filteredIssues.filter(issue => {
      const createdDate = new Date(issue.created);
      return createdDate >= sinceDate;
    });
    console.log(`  フィルタ適用: 作成日時 ${filter.createdSince} 以降`);
  }

  // 更新日時でフィルタ
  if (filter.updatedSince) {
    const sinceDate = new Date(filter.updatedSince);
    filteredIssues = filteredIssues.filter(issue => {
      if (!issue.updated) return false;
      const updatedDate = new Date(issue.updated);
      return updatedDate >= sinceDate;
    });
    console.log(`  フィルタ適用: 更新日時 ${filter.updatedSince} 以降`);
  }

  return filteredIssues;
}

// 課題キーから番号を抽出（例: "PROJECT-123" -> 123）
function extractIssueNumber(issueKey: string, projectKey: string): number {
  const prefix = `${projectKey}-`;
  if (issueKey.startsWith(prefix)) {
    const numStr = issueKey.substring(prefix.length);
    return parseInt(numStr, 10);
  }
  return 0;
}

// メイン処理を実行
main();
