const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const fs = require('fs');
const { prisma, Prisma } = require('./student.shared');
const { evaluateCourseCompletion, syncCourseCompletion } = require('../../utils/courseCompletion');
const { updateTopicProgress } = require('../../services/learningProgressService');

const getExerciseDetail = async (req, res) => {
  try {
    const exerciseId = parseInt(req.query.id);
    if (!exerciseId) return res.status(400).json({ success: false, message: 'Thiếu ID bài tập' });

    // Truy vấn bảng Exercises và kèm theo tên Topic (nếu có)
    const exercise = await prisma.exercises.findUnique({
      where: { ExerciseID: exerciseId },
      include: {
        KnowledgeTopics: {
          select: {
            TopicName: true,
            CourseID: true,
            Courses: { select: { Status: true, Title: true } }
          }
        },
        Lessons: {
          select: {
            Status: true,
            Title: true,
            Chapters: {
              select: {
                CourseID: true,
                Courses: { select: { Status: true, Title: true } }
              }
            }
          }
        }
      }
    });

    if (!exercise) return res.status(404).json({ success: false, message: 'Bài tập không tồn tại' });
    if (exercise.Lessons && exercise.Lessons.Status !== 'Published') {
      return res.status(404).json({ success: false, message: 'Bài học này chưa được giảng viên xuất bản.' });
    }
    const courseId = exercise.Lessons?.Chapters?.CourseID || exercise.KnowledgeTopics?.CourseID;
    const courseStatus = exercise.Lessons?.Chapters?.Courses?.Status || exercise.KnowledgeTopics?.Courses?.Status;
    if (courseId && courseStatus !== 'Published') {
      return res.status(404).json({ success: false, message: 'Khóa học này hiện không khả dụng.' });
    }
    if (courseId) {
      const enrollment = await prisma.enrollments.findUnique({
        where: { UserID_CourseID: { UserID: req.user.userId, CourseID: courseId } },
        select: { Status: true }
      });
      if (enrollment?.Status !== 'Active') {
        return res.status(403).json({ success: false, message: 'Bạn cần có ghi danh đã được duyệt để xem bài tập.' });
      }
    }

    // Parse TestCases JSON từ SQL Server (Giả định Giảng viên lưu dạng [{input: "...", expected: "..."}])
    let testCases = [];
    if (exercise.TestCases) {
      try { testCases = JSON.parse(exercise.TestCases); } catch (e) { console.error("Lỗi parse TestCases"); }
    }

    let practiceConfig = {};
    if (exercise.QuizConfig) {
      try {
        practiceConfig = JSON.parse(exercise.QuizConfig) || {};
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
    }
    const subtype = ['code', 'multipleChoice', 'theory'].includes(practiceConfig.subtype)
      ? practiceConfig.subtype
      : 'code';
    const studentQuestions = Array.isArray(practiceConfig.questions)
      ? practiceConfig.questions.map((question) => ({
          id: String(question?.id ?? ''),
          text: typeof question?.text === 'string' ? question.text : '',
          points: Number(question?.points) || 0,
          options: Array.isArray(question?.options)
            ? question.options.map((option) => ({
                id: String(option?.id ?? ''),
                text: typeof option?.text === 'string' ? option.text : ''
              }))
            : []
        }))
      : [];

    const visibleTestCases = Array.isArray(testCases)
      ? testCases
          .filter((testCase) => testCase?.hidden !== true)
          .map((testCase) => ({
            input: typeof testCase?.input === 'string' ? testCase.input : '',
            expected: typeof testCase?.expected === 'string' ? testCase.expected : (typeof testCase?.expectedOutput === 'string' ? testCase.expectedOutput : ''),
            expectedOutput: typeof testCase?.expectedOutput === 'string' ? testCase.expectedOutput : (typeof testCase?.expected === 'string' ? testCase.expected : ''),
            hidden: testCase?.hidden === true
          }))
      : [];

    const data = {
      id: exercise.ExerciseID,
      courseId: exercise.Lessons?.Chapters?.CourseID || exercise.KnowledgeTopics?.CourseID || null,
      title: exercise.Title,
      topicName: exercise.KnowledgeTopics?.TopicName || "General",
      type: exercise.Type || "Exercise",
      subtype,
      questions: studentQuestions,
      difficultyLevel: exercise.DifficultyLevel,
      content: exercise.Content || "Đề bài đang cập nhật",
      description: exercise.Content || "Đề bài đang cập nhật",
      starterCode: exercise.StarterCode || "# Write your solution here\n\n",
      initialCode: exercise.StarterCode || "# Write your solution here\n\n",
      hints: exercise.Hints,
      maxScore: exercise.MaxScore || 10,
      lessonTitle: exercise.Lessons?.Title || '',
      courseTitle: exercise.Lessons?.Chapters?.Courses?.Title || exercise.KnowledgeTopics?.Courses?.Title || '',
      rubric: [],
      openAt: typeof practiceConfig.openAt === 'string' && practiceConfig.openAt ? practiceConfig.openAt : null,
      closeAt: typeof practiceConfig.closeAt === 'string' && practiceConfig.closeAt ? practiceConfig.closeAt : null,
      gradingMode: practiceConfig.gradingMode === 'manual' ? 'manual' : 'auto',
      testCases: visibleTestCases
    };

    res.status(200).json({ success: true, data });
  } catch (error) {
    console.error('Lỗi lấy bài tập:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

// Lấy toàn bộ danh sách bài tập cho trang Thư viện
const getAllExercises = async (req, res) => {
  try {
      const exercises = await prisma.exercises.findMany({
      where: {
        Type: 'Practice',
        OR: [
          {
            Lessons: {
              Status: 'Published',
              Chapters: {
                Courses: {
                  Status: 'Published',
                  Enrollments: { some: { UserID: req.user.userId, Status: 'Active' } }
                }
              }
            }
          },
          {
            Lessons: null,
            KnowledgeTopics: {
              Courses: {
                Status: 'Published',
                Enrollments: { some: { UserID: req.user.userId, Status: 'Active' } }
              }
            }
          },
          { Lessons: null, KnowledgeTopics: null }
        ]
      },
      include: {
        KnowledgeTopics: { select: { TopicName: true } }
      },
      orderBy: { DifficultyLevel: 'asc' } 
    });
    
    const data = exercises.map(ex => ({
      id: ex.ExerciseID,
      title: ex.Title,
      type: ex.Type || 'Coding',
      difficultyLevel: ex.DifficultyLevel,
      timeLimit: ex.TimeLimitMinutes,
      topicName: ex.KnowledgeTopics?.TopicName || 'General'
    }));

    res.status(200).json({ success: true, data });
  } catch (error) {
    console.error('Lỗi lấy danh sách bài tập:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};


const EXERCISE_DRAFT_DIR = path.join(__dirname, '../../data/exercise-drafts');
const MAX_EXERCISE_DRAFT_LENGTH = 100000;
const EXERCISE_DRAFT_TTL_MS = Math.max(1, Number.parseInt(process.env.EXERCISE_DRAFT_TTL_DAYS || '30', 10)) * 24 * 60 * 60 * 1000;
let lastExerciseDraftCleanupAt = 0;

const getExerciseDraftPath = (userId, exerciseId) => path.join(EXERCISE_DRAFT_DIR, `${userId}_${exerciseId}.json`);

const removeExerciseCodeDraft = async (userId, exerciseId) => {
  const draftPath = getExerciseDraftPath(userId, exerciseId);
  try {
    await fs.promises.unlink(draftPath);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
};

const cleanupExerciseCodeDrafts = async ({ maxAgeMs = EXERCISE_DRAFT_TTL_MS, force = false } = {}) => {
  const now = Date.now();
  if (!force && lastExerciseDraftCleanupAt && now - lastExerciseDraftCleanupAt < 6 * 60 * 60 * 1000) {
    return { scanned: 0, deleted: 0, skipped: true };
  }
  lastExerciseDraftCleanupAt = now;

  let entries = [];
  try {
    entries = await fs.promises.readdir(EXERCISE_DRAFT_DIR, { withFileTypes: true });
  } catch (error) {
    if (error?.code === 'ENOENT') return { scanned: 0, deleted: 0, skipped: false };
    throw error;
  }

  let deleted = 0;
  for (const entry of entries) {
    if (!entry.isFile() || !/^\d+_\d+\.json$/.test(entry.name)) continue;
    const fullPath = path.join(EXERCISE_DRAFT_DIR, entry.name);
    try {
      const stat = await fs.promises.stat(fullPath);
      const age = now - stat.mtimeMs;
      if (age <= maxAgeMs) continue;
      await fs.promises.unlink(fullPath);
      deleted += 1;
    } catch (error) {
      if (error?.code !== 'ENOENT') {
        console.error('Lỗi dọn nháp bài tập:', fullPath, error);
      }
    }
  }
  return { scanned: entries.length, deleted, skipped: false };
};

const saveExerciseCodeDraft = async (req, res) => {
  const exerciseId = Number.parseInt(req.params.id, 10);
  const code = req.body?.code;

  if (!Number.isInteger(exerciseId) || exerciseId <= 0) {
    return res.status(400).json({ success: false, message: 'ID bài tập không hợp lệ.' });
  }
  if (typeof code !== 'string' || code.length > MAX_EXERCISE_DRAFT_LENGTH) {
    return res.status(400).json({ success: false, message: 'Nội dung bài làm nháp không hợp lệ.' });
  }

  try {
    if (code === '') {
      await removeExerciseCodeDraft(req.user.userId, exerciseId);
      return res.json({ success: true, message: 'Đã xóa bài làm nháp' });
    }

    await fs.promises.mkdir(EXERCISE_DRAFT_DIR, { recursive: true });
    await fs.promises.writeFile(
      getExerciseDraftPath(req.user.userId, exerciseId),
      JSON.stringify({ code, updatedAt: new Date().toISOString() }),
      'utf8'
    );
    return res.json({ success: true, message: 'Đã lưu bài làm nháp' });
  } catch (error) {
    console.error('Lỗi lưu bài làm nháp:', error);
    return res.status(500).json({ success: false, message: 'Không thể lưu bài làm nháp.' });
  }
};

const getExerciseCodeDraft = async (req, res) => {
  const exerciseId = Number.parseInt(req.params.id, 10);

  if (!Number.isInteger(exerciseId) || exerciseId <= 0) {
    return res.status(400).json({ success: false, message: 'ID bài tập không hợp lệ.' });
  }

  try {
    const raw = await fs.promises.readFile(getExerciseDraftPath(req.user.userId, exerciseId), 'utf8');
    const parsed = JSON.parse(raw);
    return res.json({
      success: true,
      data: {
        code: typeof parsed?.code === 'string' ? parsed.code : '',
        updatedAt: typeof parsed?.updatedAt === 'string' ? parsed.updatedAt : null
      }
    });
  } catch (error) {
    if (error?.code === 'ENOENT' || error instanceof SyntaxError) {
      return res.json({ success: true, data: { code: '', updatedAt: null } });
    }
    console.error('Lỗi đọc bài làm nháp:', error);
    return res.status(500).json({ success: false, message: 'Không thể đọc bài làm nháp.' });
  }
};

// API Thực thi mã Python
const MAX_PYTHON_CODE_LENGTH = 100000;
const MAX_PYTHON_TEST_CASES = 50;
const MAX_PYTHON_IO_LENGTH = 10000;
const MAX_PYTHON_OUTPUT_LENGTH = 10000;

const validatePythonExecutionPayload = (code, testCases) => {
  if (typeof code !== 'string' || !code.trim()) {
    return { ok: false, message: 'Vui lòng nhập mã nguồn' };
  }
  if (code.length > MAX_PYTHON_CODE_LENGTH) {
    return { ok: false, message: `Mã nguồn vượt quá ${MAX_PYTHON_CODE_LENGTH.toLocaleString('vi-VN')} ký tự.` };
  }
  if (!Array.isArray(testCases)) {
    return { ok: false, message: 'Danh sách testcase không hợp lệ.' };
  }
  if (testCases.length > MAX_PYTHON_TEST_CASES) {
    return { ok: false, message: `Chỉ được chạy tối đa ${MAX_PYTHON_TEST_CASES} testcase mỗi lần.` };
  }

  for (let index = 0; index < testCases.length; index += 1) {
    const tc = testCases[index] && typeof testCases[index] === 'object' ? testCases[index] : {};
    const input = typeof tc.input === 'string' ? tc.input : String(tc.input ?? '');
    const expected = typeof tc.expected === 'string'
      ? tc.expected
      : typeof tc.expectedOutput === 'string'
        ? tc.expectedOutput
        : String(tc.expected ?? tc.expectedOutput ?? '');
    if (input.length > MAX_PYTHON_IO_LENGTH || expected.length > MAX_PYTHON_IO_LENGTH) {
      return { ok: false, message: `Input/expected của testcase ${index + 1} vượt quá ${MAX_PYTHON_IO_LENGTH.toLocaleString('vi-VN')} ký tự.` };
    }
  }

  return { ok: true };
};

const normalizePythonTestCase = (testCase) => {
  const tc = testCase && typeof testCase === 'object' ? testCase : {};
  return {
    ...tc,
    input: typeof tc.input === 'string' ? tc.input : String(tc.input ?? ''),
    expected: typeof tc.expected === 'string'
      ? tc.expected
      : typeof tc.expectedOutput === 'string'
        ? tc.expectedOutput
        : String(tc.expected ?? tc.expectedOutput ?? '')
  };
};

const PYTHON_SANDBOX_RUNNER = String.raw`import ast
import builtins
import sys

ALLOWED_MODULES = {
    'abc', 'array', 'bisect', 'calendar', 'cmath', 'collections',
    'contextlib', 'copy', 'csv', 'dataclasses', 'datetime', 'decimal',
    'difflib', 'enum', 'fractions', 'functools', 'graphlib', 'heapq',
    'itertools', 'json', 'math', 'numbers', 'operator', 'pprint',
    'random', 're', 'statistics', 'string', 'textwrap', 'typing',
    'unicodedata'
}
BANNED_CALLS = {'open', 'eval', 'exec', 'compile', '__import__', 'breakpoint', 'help'}
BANNED_ATTRS = {
    '__subclasses__', '__bases__', '__mro__', '__globals__', '__builtins__',
    '__code__', '__closure__', '__func__', '__self__', '__loader__',
    '__spec__', '__file__', '__path__', '__import__'
}

def _load_and_verify(script_path):
    with builtins.open(script_path, 'r', encoding='utf-8') as f:
        source = f.read()
    tree = ast.parse(source, filename='script.py')
    used_modules = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split('.')[0]
                if root not in ALLOWED_MODULES:
                    raise PermissionError(f"Module '{root}' is not allowed")
                used_modules.add(alias.name)
        elif isinstance(node, ast.ImportFrom):
            root = (node.module or '').split('.')[0]
            if node.level > 0 or root not in ALLOWED_MODULES:
                raise PermissionError(f"Module '{node.module}' is not allowed")
            used_modules.add(node.module)
        elif isinstance(node, ast.Name) and node.id in BANNED_CALLS:
            raise PermissionError(f"Builtin '{node.id}' is not allowed")
        elif isinstance(node, ast.Attribute) and node.attr in BANNED_ATTRS:
            raise PermissionError(f"Attribute '{node.attr}' is not allowed")
    for mod in used_modules:
        builtins.__import__(mod)
    return builtins.compile(tree, 'script.py', 'exec')

def _main():
    script_path = sys.argv[1]
    code_obj = _load_and_verify(script_path)
    orig_import = builtins.__import__

    def _safe_import(name, globals=None, locals=None, fromlist=(), level=0):
        root = name.split('.')[0]
        if level > 0 or root not in ALLOWED_MODULES:
            raise PermissionError(f"Module '{name}' is not allowed")
        return orig_import(name, globals, locals, fromlist, level)

    safe_builtins = dict(builtins.__dict__)
    for banned in ('open', 'eval', 'exec', 'compile', 'breakpoint', 'help'):
        safe_builtins.pop(banned, None)
    safe_builtins['__import__'] = _safe_import

    sys.setrecursionlimit(500)
    exec_fn = builtins.exec
    state = {'entered': False}
    blocked_prefixes = (
        'os.', 'subprocess.', 'socket.', 'urllib.', 'http.', 'ftplib.',
        'smtplib.', 'poplib.', 'imaplib.', 'telnetlib.', 'ctypes.',
        'winreg.', 'msvcrt.', 'shutil.', 'tempfile.', 'glob.', 'pty.',
        'mmap.', 'sqlite3.', 'webbrowser.'
    )
    blocked_exact = {
        'open', 'compile', 'eval', 'breakpoint',
        'sys._getframe', 'sys._current_frames', 'sys.addaudithook'
    }

    def _audit_hook(event, args):
        if event == 'exec':
            if not state['entered'] and args and args[0] is code_obj:
                state['entered'] = True
                return
            raise PermissionError('Dynamic code execution is blocked')
        if event in blocked_exact or event.startswith(blocked_prefixes):
            raise PermissionError(f'Blocked operation: {event}')

    safe_globals = {'__name__': '__main__', '__builtins__': safe_builtins}
    sys.addaudithook(_audit_hook)
    exec_fn(code_obj, safe_globals)

if __name__ == '__main__':
    _main()
`;

const runPythonTests = async (code, testCases) => {
  const normalizedTestCases = (Array.isArray(testCases) ? testCases : []).map(normalizePythonTestCase);
  const validation = validatePythonExecutionPayload(code, normalizedTestCases);
  if (!validation.ok) {
    throw Object.assign(new Error(validation.message), { statusCode: 400 });
  }

  const tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'pylearn-python-run-'));
  const filePath = path.join(tempDir, 'script.py');
  const runnerPath = path.join(tempDir, 'runner.py');

  try {
    await fs.promises.writeFile(filePath, code, 'utf8');
    await fs.promises.writeFile(runnerPath, PYTHON_SANDBOX_RUNNER, 'utf8');
    const results = [];

    for (const tc of normalizedTestCases) {
      const result = await new Promise((resolve) => {
        let settled = false;
        let pendingPayload = null;
        let closed = false;
        let output = '';
        let error = '';
        let outputLimitExceeded = false;
        let pythonProcess = null;
        let closeFallbackTimer = null;

        const finalizeResolve = () => {
          if (!pendingPayload) return;
          const payload = pendingPayload;
          pendingPayload = null;
          if (closeFallbackTimer) clearTimeout(closeFallbackTimer);
          resolve(payload);
        };

        const finish = (payload, waitForClose = false) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          pendingPayload = payload;
          if (!waitForClose || closed || !pythonProcess) {
            finalizeResolve();
          } else {
            closeFallbackTimer = setTimeout(finalizeResolve, 300);
          }
        };

        const killProcessTree = () => {
          if (!pythonProcess || pythonProcess.killed) return;
          try {
            if (process.platform === 'win32' && pythonProcess.pid) {
              spawn('taskkill', ['/pid', String(pythonProcess.pid), '/T', '/F'], {
                windowsHide: true,
                stdio: 'ignore'
              });
              return;
            }
            pythonProcess.kill('SIGKILL');
          } catch {
            try { pythonProcess.kill(); } catch {}
          }
        };

        const appendOutput = (chunk, target) => {
          if (settled || outputLimitExceeded) return;
          const text = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
          const nextLength = output.length + error.length + text.length;
          if (nextLength > MAX_PYTHON_OUTPUT_LENGTH) {
            outputLimitExceeded = true;
            killProcessTree();
            finish({ status: 'Error', actual: `Output vượt quá ${MAX_PYTHON_OUTPUT_LENGTH.toLocaleString('vi-VN')} ký tự.`, passed: false }, true);
            return;
          }
          if (target === 'stdout') output += text;
          else error += text;
        };

        try {
          // -I ignores PYTHON* env vars, so pass -X utf8 explicitly for Vietnamese UTF-8 I/O on Windows
          pythonProcess = spawn('python', ['-I', '-X', 'utf8', runnerPath, filePath], {
            cwd: tempDir,
            windowsHide: true,
            env: {
              PATH: process.env.PATH || '',
              SYSTEMROOT: process.env.SYSTEMROOT || '',
              WINDIR: process.env.WINDIR || '',
              PYTHONIOENCODING: 'utf-8',
              PYTHONUTF8: '1'
            },
            stdio: ['pipe', 'pipe', 'pipe']
          });
        } catch {
          closed = true;
          finish({ status: 'Error', actual: 'Không thể khởi chạy trình thực thi Python.', passed: false });
          return;
        }

        const timeout = setTimeout(() => {
          killProcessTree();
          finish({ status: 'Error', actual: 'Timeout: Chạy quá 3 giây', passed: false }, true);
        }, 3000);

        pythonProcess.on('error', () => {
          closed = true;
          killProcessTree();
          finish({ status: 'Error', actual: 'Không thể khởi chạy trình thực thi Python.', passed: false });
        });

        if (tc.input) {
          try {
            pythonProcess.stdin.write(tc.input + '\n', 'utf8');
          } catch {}
        }
        try { pythonProcess.stdin.end(); } catch {}

        pythonProcess.stdout.setEncoding('utf8');
        pythonProcess.stderr.setEncoding('utf8');
        pythonProcess.stdout.on('data', (data) => appendOutput(data, 'stdout'));
        pythonProcess.stderr.on('data', (data) => appendOutput(data, 'stderr'));

        pythonProcess.on('close', (code, signal) => {
          closed = true;
          if (settled) {
            finalizeResolve();
            return;
          }
          if (outputLimitExceeded) {
            finish({ status: 'Error', actual: `Output vượt quá ${MAX_PYTHON_OUTPUT_LENGTH.toLocaleString('vi-VN')} ký tự.`, passed: false });
            return;
          }
          if (error) {
            finish({ status: 'Error', actual: 'Lỗi khi thực thi mã Python.', passed: false });
            return;
          }
          if (code !== 0 || signal) {
            finish({ status: 'Error', actual: 'Lỗi khi thực thi mã Python.', passed: false });
            return;
          }
          const actualOutput = output.trim();
          const expectedOutput = tc.expected ? tc.expected.trim() : '';
          const passed = actualOutput === expectedOutput;
          finish({ status: passed ? 'Pass' : 'Fail', actual: actualOutput, passed });
        });
      });

      results.push({ ...tc, ...result });
    }

    return results;
  } finally {
    await fs.promises.rm(tempDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }).catch(() => {});
  }
};

const executeCode = async (req, res) => {
  const { code, testCases } = req.body || {};
  const normalizedTestCases = Array.isArray(testCases) ? testCases : [];
  const validation = validatePythonExecutionPayload(code, normalizedTestCases);

  if (!validation.ok) {
    return res.status(400).json({ success: false, message: validation.message });
  }

  try {
    const results = await runPythonTests(code, normalizedTestCases);
    const mappedResults = results.map((item) => ({
      ...item,
      expectedOutput: typeof item?.expected === 'string' ? item.expected : '',
      actualOutput: typeof item?.actual === 'string' ? item.actual : ''
    }));
    return res.status(200).json({ success: true, results: mappedResults });
  } catch (err) {
    if (err?.statusCode === 400) {
      return res.status(400).json({ success: false, message: err.message || 'Dữ liệu thực thi không hợp lệ.' });
    }
    console.error('Lỗi quá trình chạy code:', err);
    return res.status(500).json({ success: false, message: 'Lỗi máy chủ khi chạy code' });
  }
};

// Lưu kết quả nộp bài tập chuẩn theo Database PythonElearning
const submitExercise = async (req, res) => {
  try {
    // 1. LẤY ID NGƯỜI DÙNG TỪ TOKEN
    const studentId = req.user?.userId;

    if (!studentId) {
      return res.status(401).json({ success: false, message: 'Lỗi xác thực: Không tìm thấy ID học viên.' });
    }

    const { exerciseId, courseId, code, answers, timeSpentSeconds } = req.body;
    const safeSeconds = Math.min(7200, Math.max(0, Math.round(Number(timeSpentSeconds) || 0)));

    if (
      !Number.isSafeInteger(Number(exerciseId)) ||
      Number(exerciseId) <= 0 ||
      !Number.isSafeInteger(Number(courseId)) ||
      Number(courseId) <= 0
    ) {
      return res.status(400).json({ success: false, message: 'Thiếu dữ liệu nộp bài.' });
    }

    const exIdInt = parseInt(exerciseId);
    const cIdInt = parseInt(courseId);

    // 2. LẤY THÔNG TIN BÀI TẬP VÀ XỬ LÝ KHÓA NGOẠI (TOPIC_ID)
    const exercise = await prisma.exercises.findUnique({
      where: { ExerciseID: exIdInt },
      select: {
        MaxScore: true,
        TopicID: true,
        TestCases: true,
        QuizConfig: true,
        KnowledgeTopics: {
          select: {
            CourseID: true,
            Courses: { select: { Status: true } }
          }
        },
        Lessons: {
          select: {
            Status: true,
            Title: true,
            Chapters: {
              select: {
                Title: true,
                CourseID: true,
                Courses: { select: { Status: true } }
              }
            }
          }
        }
      }
    });

    if (!exercise) return res.status(404).json({ success: false, message: 'Bài tập không tồn tại.' });
    if (exercise.Lessons && exercise.Lessons.Status !== 'Published') {
      return res.status(404).json({ success: false, message: 'Bài học này chưa được giảng viên xuất bản.' });
    }
    const exerciseCourseId = exercise.Lessons?.Chapters?.CourseID || exercise.KnowledgeTopics?.CourseID;
    const courseStatus = exercise.Lessons?.Chapters?.Courses?.Status || exercise.KnowledgeTopics?.Courses?.Status;
    if (exerciseCourseId && courseStatus !== 'Published') {
      return res.status(409).json({ success: false, message: 'Khóa học này hiện không khả dụng, không thể nộp bài.' });
    }
    if (
      exerciseCourseId !== cIdInt ||
      (exercise.TopicID && exercise.KnowledgeTopics?.CourseID !== cIdInt)
    ) {
      return res.status(400).json({ success: false, message: 'Khóa học không khớp với bài tập.' });
    }

    const activeEnrollment = await prisma.enrollments.findFirst({
      where: { UserID: studentId, CourseID: cIdInt, Status: 'Active' },
      select: { EnrollmentID: true }
    });
    if (!activeEnrollment) {
      return res.status(403).json({ success: false, message: 'Bạn cần có ghi danh đang hoạt động trong khóa học để nộp bài.' });
    }
    
    let practiceConfig = {};
    if (exercise.QuizConfig) {
      try {
        practiceConfig = JSON.parse(exercise.QuizConfig) || {};
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
    }
    const subtype = ['code', 'multipleChoice', 'theory'].includes(practiceConfig.subtype)
      ? practiceConfig.subtype
      : 'code';

    if (subtype === 'theory') {
      return res.status(400).json({ success: false, message: 'Bài lý thuyết chỉ để đọc, không cần nộp bài.' });
    }

    let submittedCode = typeof code === 'string' ? code : '';
    let expectedTestCases = [];
    let serverTestResults = [];
    let testCases = [];
    let mcqResults = [];
    let verifiedPassed = false;
    let scoreEarned = 0;

    if (subtype === 'multipleChoice') {
      const practiceQuestions = Array.isArray(practiceConfig.questions) ? practiceConfig.questions : [];
      if (!Array.isArray(answers) || !practiceQuestions.length) {
        return res.status(400).json({ success: false, message: 'Thiếu dữ liệu nộp bài.' });
      }
      const answersByQuestion = new Map(
        answers.map((answer) => [String(answer?.questionId), answer?.value])
      );
      if (answersByQuestion.size !== practiceQuestions.length ||
          practiceQuestions.some((question) => !answersByQuestion.has(String(question?.id)))) {
        return res.status(400).json({ success: false, message: 'Vui lòng trả lời đầy đủ câu hỏi.' });
      }

      let totalPoints = 0;
      let earnedPoints = 0;
      for (const question of practiceQuestions) {
        const correctOption = Array.isArray(question?.options)
          ? question.options.find((option) => option?.isCorrect === true)
          : null;
        const selected = answersByQuestion.get(String(question?.id));
        const isCorrect = Boolean(correctOption) && String(selected) === String(correctOption.id);
        const points = Number(question?.points) > 0 ? Number(question.points) : 1;
        totalPoints += points;
        if (isCorrect) earnedPoints += points;
        mcqResults.push({
          questionId: String(question?.id ?? ''),
          question: typeof question?.text === 'string' ? question.text : '',
          selectedAnswerId: selected === undefined || selected === null ? null : String(selected),
          correctAnswerId: correctOption ? String(correctOption.id) : null,
          points,
          earnedPoints: isCorrect ? points : 0,
          passed: isCorrect
        });
      }
      verifiedPassed = totalPoints > 0 && earnedPoints === totalPoints;
      scoreEarned = totalPoints > 0
        ? Number((((exercise?.MaxScore || 10) * earnedPoints) / totalPoints).toFixed(2))
        : 0;
    } else {
      if (typeof code !== 'string' || !code.trim()) {
        return res.status(400).json({ success: false, message: 'Vui lòng nhập mã nguồn.' });
      }
      if (exercise.TestCases) {
        try {
          const parsedTestCases = JSON.parse(exercise.TestCases);
          if (Array.isArray(parsedTestCases)) expectedTestCases = parsedTestCases;
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error;
        }
      }

      serverTestResults = await runPythonTests(submittedCode, expectedTestCases);
      verifiedPassed = serverTestResults.length > 0 && serverTestResults.every((item) => item.passed);
      testCases = serverTestResults.map((testCase, index) => ({
        input: typeof testCase?.input === 'string' ? testCase.input : '',
        expected: typeof testCase?.expected === 'string' ? testCase.expected : '',
        expectedOutput: typeof testCase?.expected === 'string' ? testCase.expected : '',
        actual: typeof testCase?.actual === 'string' ? testCase.actual : '',
        actualOutput: typeof testCase?.actual === 'string' ? testCase.actual : '',
        status: ['Pass', 'Fail', 'Error'].includes(testCase?.status) ? testCase.status : testCase.passed ? 'Pass' : 'Fail',
        passed: testCase.passed === true,
        hidden: expectedTestCases[index]?.hidden === true
      }));
      scoreEarned = verifiedPassed ? (exercise?.MaxScore || 10) : 0;
    }

    // 3. XỬ LÝ LỖI KHÓA NGOẠI TẬN GỐC (TỰ TẠO TOPIC NẾU THIẾU)
    let validTopicId = exercise?.TopicID;
    
    if (!validTopicId) {
      const chapterTopicName = (exercise?.Lessons?.Chapters?.Title || "General Programming (Auto-generated)").slice(0, 150);
      let fallbackTopic = await prisma.knowledgeTopics.findFirst({
         where: { CourseID: cIdInt, TopicName: chapterTopicName }
      });

      if (!fallbackTopic) {
         fallbackTopic = await prisma.knowledgeTopics.create({
            data: {
               CourseID: cIdInt,
               TopicName: chapterTopicName,
               Description: exercise?.Lessons?.Title || "Chủ đề tự động tạo cho các bài tập thực hành Code."
            }
         });
      }
      validTopicId = fallbackTopic.TopicID;
    }

    // 4. TRANSACTION GHI DỮ LIỆU
    const result = await prisma.$transaction(async (prisma) => {
      const submittedAt = new Date();
      const startedAt = new Date(submittedAt.getTime() - safeSeconds * 1000);
      
      // BƯỚC 1: Tạo TestAttempt
      const attempt = await prisma.testAttempts.create({
        data: {
          UserID: studentId,
          ExerciseID: exIdInt,
          StartTime: startedAt,
          EndTime: submittedAt,
          TotalScore: scoreEarned
        }
      });

      // BƯỚC 2: Tìm hoặc tạo Question giả
      let firstQuestion = await prisma.testQuestions.findFirst({
        where: { ExerciseID: exIdInt }
      });

      if (!firstQuestion) {
        firstQuestion = await prisma.testQuestions.create({
          data: {
            ExerciseID: exIdInt,
            TopicID: validTopicId, // Đảm bảo 100% có TopicID hợp lệ
            Content: "Coding Challenge",
            Points: exercise?.MaxScore || 10
          }
        });
      }

      // BƯỚC 3: Lưu mã code vào Submissions
      await prisma.submissions.create({
        data: {
          AttemptID: attempt.AttemptID,
          QuestionID: firstQuestion.QuestionID,
          CodeSubmitted: JSON.stringify({ answer: submittedCode, code: submittedCode, testCases, subtype, questions: mcqResults }),
          IsCorrect: verifiedPassed,
          ScoreEarned: scoreEarned
        }
      });

      // BƯỚC 4: Ghi nhận hoạt động vào LearningActivities (để trống CreatedAt để đồng nhất DEFAULT sysdatetime())
      await prisma.learningActivities.create({
        data: {
          UserID: studentId,
          CourseID: cIdInt,
          ExerciseID: exIdInt,
          ActionType: 'Submit Code',
          TimeSpentSeconds: safeSeconds,
          Score: scoreEarned,
          IsCompleted: verifiedPassed
        }
      });

      await updateTopicProgress(prisma, {
        userId: studentId,
        topicId: validTopicId,
        attempted: 1,
        correct: verifiedPassed ? 1 : 0,
        averageScore: verifiedPassed ? 100 : 0,
        attemptedAt: submittedAt
      });

      if (verifiedPassed) {
        await prisma.learningPathItems.updateMany({
          where: {
            TargetExerciseID: exIdInt,
            LearningPaths: {
              is: { UserID: studentId, CourseID: cIdInt, Status: 'Active' }
            }
          },
          data: { IsCompleted: true }
        });
      }

      return attempt;
    });

    await removeExerciseCodeDraft(studentId, exIdInt).catch((draftError) => {
      console.error('Không thể xóa bài làm nháp sau khi nộp bài:', draftError);
    });
    void cleanupExerciseCodeDrafts().catch((cleanupError) => {
      console.error('Không thể dọn nháp bài tập cũ:', cleanupError);
    });

    const courseCompletion = await syncCourseCompletion(prisma, studentId, cIdInt);
    res.status(200).json({
      success: true,
      message: 'Đã lưu kết quả thành công',
      data: {
        ...result,
        score: scoreEarned,
        maxScore: exercise?.MaxScore || 10,
        passed: verifiedPassed,
        testResults: testCases,
        questionResults: mcqResults,
        feedback: subtype === 'multipleChoice'
          ? verifiedPassed
            ? 'Bài làm đã trả lời đúng toàn bộ câu hỏi.'
            : 'Bài làm chưa trả lời đúng toàn bộ câu hỏi.'
          : verifiedPassed
            ? 'Bài làm đã vượt qua toàn bộ test case hiển thị.'
            : 'Bài làm chưa vượt qua toàn bộ test case.',
        courseCompletion
      }
    });
  } catch (error) {
    console.error('Lỗi lưu nộp bài:', error);
    res.status(500).json({ success: false, message: 'Lỗi server khi lưu bài' });
  }
};


module.exports = {
  getAllExercises,
  getExerciseDetail,
  saveExerciseCodeDraft,
  cleanupExerciseCodeDrafts,
  getExerciseCodeDraft,
  runPythonTests,
  executeCode,
  submitExercise
};
