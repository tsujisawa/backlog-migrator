import * as fs from 'fs';
import * as path from 'path';

export interface AttachmentError {
  issueKey: string;
  issueId: number;
  attachmentId: number;
  filename: string;
  error: string;
}

export interface IssueError {
  issueKey: string;
  issueId: number;
  summary: string;
  error: string;
}

export class ErrorLogger {
  private attachmentErrors: AttachmentError[] = [];
  private issueErrors: IssueError[] = [];
  private logDir: string;

  constructor() {
    this.logDir = path.join(process.cwd(), 'logs');
    if (!fs.existsSync(this.logDir)) {
      fs.mkdirSync(this.logDir, { recursive: true });
    }
  }

  addAttachmentError(error: AttachmentError): void {
    this.attachmentErrors.push(error);
  }

  addIssueError(error: IssueError): void {
    this.issueErrors.push(error);
  }

  writeErrorLog(): void {
    if (this.attachmentErrors.length === 0 && this.issueErrors.length === 0) {
      console.log('\n✓ エラーはありませんでした');
      return;
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').split('Z')[0];
    const errorLogPath = path.join(this.logDir, `migration_errors_${timestamp}.log`);

    let logContent = '='.repeat(60) + '\n';
    logContent += 'Backlog 移行エラーログ\n';
    logContent += '='.repeat(60) + '\n\n';

    // 課題エラー
    if (this.issueErrors.length > 0) {
      logContent += `■ 課題移行エラー (${this.issueErrors.length}件)\n`;
      logContent += '='.repeat(60) + '\n';
      for (const error of this.issueErrors) {
        logContent += `課題キー: ${error.issueKey}\n`;
        logContent += `課題ID: ${error.issueId}\n`;
        logContent += `件名: ${error.summary}\n`;
        logContent += `エラー: ${error.error}\n`;
        logContent += `URL: https://nodejpn.backlog.com/view/${error.issueKey}\n`;
        logContent += '-'.repeat(60) + '\n';
      }
      logContent += '\n';
    }

    // 添付ファイルエラー
    if (this.attachmentErrors.length > 0) {
      logContent += `■ 添付ファイル移行エラー (${this.attachmentErrors.length}件)\n`;
      logContent += '='.repeat(60) + '\n';
      for (const error of this.attachmentErrors) {
        logContent += `課題キー: ${error.issueKey}\n`;
        logContent += `課題ID: ${error.issueId}\n`;
        logContent += `添付ファイルID: ${error.attachmentId}\n`;
        logContent += `ファイル名: ${error.filename}\n`;
        logContent += `エラー: ${error.error}\n`;
        logContent += `元のURL: https://nodejpn.backlog.com/downloadAttachment/${error.attachmentId}/${encodeURIComponent(error.filename)}\n`;
        logContent += `課題URL: https://nodejpn.backlog.com/view/${error.issueKey}\n`;
        logContent += '-'.repeat(60) + '\n';
      }
      logContent += '\n';
    }

    // 手動対応手順
    logContent += '■ 手動対応手順\n';
    logContent += '='.repeat(60) + '\n';
    if (this.issueErrors.length > 0) {
      logContent += '\n【課題エラー】\n';
      logContent += '1. 上記の課題URLにアクセスして、元の課題を確認\n';
      logContent += '2. エラー内容を確認して、手動で課題を作成\n';
      logContent += '   - 日付フォーマットエラーの場合: 日付を yyyy-MM-dd 形式に修正\n';
      logContent += '   - その他のエラー: エラーメッセージに従って対応\n\n';
    }
    if (this.attachmentErrors.length > 0) {
      logContent += '\n【添付ファイルエラー】\n';
      logContent += '1. 元のURLからファイルをダウンロード\n';
      logContent += '2. 移行先の課題URLにアクセスして、手動でファイルを添付\n\n';
    }

    fs.writeFileSync(errorLogPath, logContent, 'utf-8');
    console.log(`\n⚠️  エラーログを出力しました: ${errorLogPath}`);
    console.log(`   課題エラー: ${this.issueErrors.length}件`);
    console.log(`   添付ファイルエラー: ${this.attachmentErrors.length}件`);
  }

  getErrorCounts(): { issues: number; attachments: number } {
    return {
      issues: this.issueErrors.length,
      attachments: this.attachmentErrors.length,
    };
  }
}