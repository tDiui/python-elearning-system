const fs = require('fs/promises');
const path = require('path');

const getBackupDir = () => {
  const dir = process.env.BACKUP_DIR;
  if (!dir || !dir.trim()) return null;
  return path.resolve(dir.trim());
};

const ensureDir = async (dir) => {
  await fs.mkdir(dir, { recursive: true });
};

const isSafeBackupName = (name) => /^[A-Za-z0-9][A-Za-z0-9._-]*\.(bak|sql)$/i.test(name);

const logAction = async (dir, action, detail) => {
  try {
    const logFile = path.join(dir, 'backup-actions.log');
    const line = `[${new Date().toISOString()}] ${action} ${detail}\n`;
    await fs.appendFile(logFile, line, 'utf8');
  } catch (error) {
    console.error('Không thể ghi log backup:', error);
  }
};

const listBackups = async (req, res) => {
  const dir = getBackupDir();
  if (!dir) {
    return res.status(503).json({ success: false, message: 'Chưa cấu hình BACKUP_DIR trong backend .env.' });
  }
  try {
    await ensureDir(dir);
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const backups = [];
    for (const entry of entries) {
      if (!entry.isFile() || !isSafeBackupName(entry.name)) continue;
      const fullPath = path.join(dir, entry.name);
      const stat = await fs.stat(fullPath);
      backups.push({ name: entry.name, size: stat.size, createdAt: stat.birthtime, modifiedAt: stat.mtime });
    }
    backups.sort((a, b) => new Date(b.modifiedAt) - new Date(a.modifiedAt));
    await logAction(dir, 'LIST', `by=${req.user?.userId || 'unknown'} count=${backups.length}`);
    return res.json({ success: true, data: { backupDirConfigured: true, backups } });
  } catch (error) {
    console.error('Lỗi lấy danh sách backup:', error);
    return res.status(500).json({ success: false, message: 'Không thể lấy danh sách bản sao lưu.' });
  }
};

const createBackup = async (req, res) => {
  const dir = getBackupDir();
  if (!dir) {
    return res.status(503).json({ success: false, message: 'Chưa cấu hình BACKUP_DIR trong backend .env.' });
  }
  try {
    await ensureDir(dir);
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const name = `pylearn-backup-${timestamp}.bak`;
    if (!isSafeBackupName(name)) {
      return res.status(400).json({ success: false, message: 'Tên file backup không hợp lệ.' });
    }
    await logAction(dir, 'BACKUP_REQUEST', `by=${req.user?.userId || 'unknown'} file=${name}`);
    // TODO(DB thực tế): thực thi SQL Server BACKUP DATABASE tại đây.
    // Theo yêu cầu hiện tại: chưa chạy lệnh SQL/DB thật, chỉ tạo khung API.
    return res.status(501).json({
      success: false,
      code: 'E3',
      message: 'Chức năng sao lưu đã có khung API nhưng chưa thực thi lệnh SQL Server trong môi trường hiện tại. Vui lòng cấu hình và chạy backup trên DB thật.'
    });
  } catch (error) {
    console.error('Lỗi tạo backup:', error);
    await logAction(dir, 'BACKUP_ERROR', `by=${req.user?.userId || 'unknown'} error=${error.message}`);
    return res.status(500).json({ success: false, code: 'E3', message: 'Không thể tạo bản sao lưu. Dữ liệu hiện tại không bị thay đổi.' });
  }
};

const restoreBackup = async (req, res) => {
  const dir = getBackupDir();
  if (!dir) {
    return res.status(503).json({ success: false, message: 'Chưa cấu hình BACKUP_DIR trong backend .env.' });
  }
  try {
    await ensureDir(dir);
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!isSafeBackupName(name)) {
      return res.status(400).json({ success: false, message: 'Tên bản sao lưu không hợp lệ.' });
    }
    const fullPath = path.resolve(dir, name);
    if (path.dirname(fullPath) !== dir) {
      return res.status(400).json({ success: false, message: 'Đường dẫn bản sao lưu không hợp lệ.' });
    }
    await fs.access(fullPath);
    await logAction(dir, 'RESTORE_REQUEST', `by=${req.user?.userId || 'unknown'} file=${name}`);
    // TODO(DB thực tế): thực thi SQL Server RESTORE DATABASE ... WITH REPLACE tại đây.
    // Theo yêu cầu hiện tại: chưa chạy lệnh SQL/DB thật, chỉ tạo khung API.
    return res.status(501).json({
      success: false,
      code: 'E3',
      message: 'Chức năng phục hồi đã có khung API nhưng chưa thực thi lệnh SQL Server trong môi trường hiện tại. Vui lòng chỉ test restore trên DB thử nghiệm.'
    });
  } catch (error) {
    if (error.code === 'ENOENT') {
      return res.status(404).json({ success: false, message: 'Không tìm thấy bản sao lưu đã chọn.' });
    }
    console.error('Lỗi phục hồi backup:', error);
    await logAction(dir, 'RESTORE_ERROR', `by=${req.user?.userId || 'unknown'} error=${error.message}`);
    return res.status(500).json({ success: false, code: 'E3', message: 'Không thể phục hồi bản sao lưu. Dữ liệu hiện tại không bị thay đổi.' });
  }
};

module.exports = { listBackups, createBackup, restoreBackup };
