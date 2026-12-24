const express = require('express');
const cors = require('cors');
require('dotenv').config();

// 1. Import Prisma Client
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const app = express();
app.set('trust proxy', 1);
const allowedOrigins = [
  process.env.FRONTEND_URL,
  ...(process.env.CORS_ORIGINS || '').split(','),
]
  .map((origin) => origin && origin.trim().replace(/\/$/, ''))
  .filter(Boolean);
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin.replace(/\/$/, ''))) {
      return callback(null, true);
    }
    return callback(null, false);
  }
}));
app.use(express.json());

// API kiểm tra trạng thái Backend
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', message: 'Backend Node.js đang hoạt động tốt!' });
});

// shortcut: in-memory telemetry resets on backend restart, persist aggregates if scaling multi-instance
app.locals.telemetry = { startedAt: new Date(), totalRequests: 0, totalDurationMs: 0, errorCount: 0 };
app.use('/api', (req, res, next) => {
  if (req.path === '/health') return next();
  const startNs = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    app.locals.telemetry.totalRequests += 1;
    app.locals.telemetry.totalDurationMs += durationMs;
    if (res.statusCode >= 500) app.locals.telemetry.errorCount += 1;
  });
  next();
});

// Tích hợp Auth Routes
const authRoutes = require('./routes/auth/authRoutes');
app.use('/api/auth', authRoutes);

const { cleanupExerciseCodeDrafts } = require('./controllers/student/studentController');
const EXERCISE_DRAFT_CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000;
const scheduleExerciseDraftCleanup = () => {
  const run = () => {
    void cleanupExerciseCodeDrafts().catch((error) => {
      console.error('Lỗi dọn nháp bài tập cũ:', error);
    });
  };
  run();
  const timer = setInterval(run, EXERCISE_DRAFT_CLEANUP_INTERVAL_MS);
  if (typeof timer.unref === 'function') timer.unref();
};

// 2. Khu vực dành riêng cho Sinh viên
const studentRoutes = require('./routes/student/studentRoutes');
app.use('/api/student', studentRoutes);

const teacherRoutes = require('./routes/teacher/teacherRoutes');
app.use('/api/teacher', teacherRoutes);

const adminUserRoutes = require('./routes/admin/userRoutes');
app.use('/api/admin', adminUserRoutes);

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server Backend đang chạy tại http://localhost:${PORT}`);
  scheduleExerciseDraftCleanup();
});