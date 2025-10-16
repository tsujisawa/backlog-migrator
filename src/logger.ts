import * as fs from 'fs';
import * as path from 'path';

class Logger {
  private logFilePath: string;
  private logStream: fs.WriteStream;

  constructor() {
    // logsディレクトリを作成
    const logsDir = path.join(process.cwd(), 'logs');
    if (!fs.existsSync(logsDir)) {
      fs.mkdirSync(logsDir, { recursive: true });
    }

    // タイムスタンプ付きのログファイル名
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').split('Z')[0];
    this.logFilePath = path.join(logsDir, `migration_${timestamp}.log`);

    // ログファイルのWriteStreamを作成
    this.logStream = fs.createWriteStream(this.logFilePath, { flags: 'a' });

    this.info(`ログファイル: ${this.logFilePath}`);
  }

  private formatMessage(level: string, message: string): string {
    const timestamp = new Date().toISOString();
    return `[${timestamp}] [${level}] ${message}`;
  }

  private writeToFile(message: string): void {
    this.logStream.write(message + '\n');
  }

  log(message: string): void {
    console.log(message);
    this.writeToFile(this.formatMessage('INFO', message));
  }

  info(message: string): void {
    console.log(message);
    this.writeToFile(this.formatMessage('INFO', message));
  }

  error(message: string, error?: any): void {
    console.error(message);
    this.writeToFile(this.formatMessage('ERROR', message));
    if (error) {
      const errorDetails = error.stack || error.toString();
      this.writeToFile(errorDetails);
    }
  }

  warn(message: string): void {
    console.warn(message);
    this.writeToFile(this.formatMessage('WARN', message));
  }

  close(): void {
    this.logStream.end();
  }

  getLogFilePath(): string {
    return this.logFilePath;
  }
}

export const logger = new Logger();