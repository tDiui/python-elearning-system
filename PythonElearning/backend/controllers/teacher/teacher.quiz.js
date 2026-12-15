const { prisma, Prisma } = require('./teacher.shared');
const { syncCourseCompletion } = require('../../utils/courseCompletion');
const { updateTopicProgress } = require('../../services/learningProgressService');

const calculateScorePercentage = (score, maxScore) => {
  const scoreValue = Number(score);
  const maxScoreValue = Number(maxScore);
  if (!Number.isFinite(scoreValue)) return 0;
  const scoreScale = scoreValue > 10 ? 100 : maxScoreValue || 10;
  return Math.min(100, Math.max(0, scoreValue / scoreScale * 100));
};

const getTeacherQuizzes = async (req, res) => {
  try {
    const teacherId = req.user.userId;
    const requestedCourseId = req.query.courseId === undefined ? null : Number(req.query.courseId);
    if (
      req.query.courseId !== undefined &&
      (!Number.isSafeInteger(requestedCourseId) || requestedCourseId <= 0)
    ) {
      return res.status(400).json({ success: false, message: 'ID khóa học không hợp lệ.' });
    }
    const courseFilter = requestedCourseId ? { CourseID: requestedCourseId } : {};
    const quizzes = await prisma.exercises.findMany({
      where: {
        Type: 'Quiz',
        Lessons: { Chapters: { Courses: { InstructorID: teacherId }, ...courseFilter } }
      },
      include: { Lessons: { include: { Chapters: true } } }
    });

    const quizAttempts = quizzes.length
      ? await prisma.testAttempts.findMany({
          where: { ExerciseID: { in: quizzes.map((quiz) => quiz.ExerciseID) } },
          select: { ExerciseID: true, UserID: true, TotalScore: true }
        })
      : [];
    const attemptsByQuiz = new Map();

    for (const attempt of quizAttempts) {
      const attempts = attemptsByQuiz.get(attempt.ExerciseID) || [];
      attempts.push(attempt);
      attemptsByQuiz.set(attempt.ExerciseID, attempts);
    }

    const formattedQuizzes = quizzes.map(q => {
      const config = q.QuizConfig ? JSON.parse(q.QuizConfig) : {
        questionCount: 0, passScore: 70, maxAttempts: 0,
        openAt: null, closeAt: null, gradingMode: 'auto',
        types: { multipleChoice: 0, trueFalse: 0, fillIn: 0, essay: 0, code: 0 },
        tags: []
      };
      const maxAttempts = Number(config.maxAttempts);
      config.maxAttempts = Number.isInteger(maxAttempts) && maxAttempts >= 0 ? maxAttempts : 0;
      config.openAt = typeof config.openAt === 'string' && config.openAt ? config.openAt : null;
      config.closeAt = typeof config.closeAt === 'string' && config.closeAt ? config.closeAt : null;
      config.gradingMode = config.gradingMode === 'manual' ? 'manual' : 'auto';
      config.types = {
        multipleChoice: 0,
        trueFalse: 0,
        fillIn: 0,
        essay: 0,
        code: 0,
        ...(config.types || {})
      };
      config.tags = Array.isArray(config.tags) ? config.tags : [];
      config.questions = Array.isArray(config.questions) ? config.questions : [];
      const attempts = attemptsByQuiz.get(q.ExerciseID) || [];
      const passScore = Number(config.passScore);
      const studentIds = new Set(attempts.map((attempt) => attempt.UserID));
      const attemptScores = attempts.map((attempt) => {
        const score = Number(attempt.TotalScore);
        const scoreScale = score > 10 ? 100 : Number(q.MaxScore) || 10;
        return scoreScale > 0 ? Math.min((score / scoreScale) * 100, 100) : 0;
      });
      const averageScore = attemptScores.length
        ? attemptScores.reduce((sum, score) => sum + score, 0) / attemptScores.length
        : 0;
      const passCount = Number.isFinite(passScore)
        ? attemptScores.filter((score) => score >= passScore).length
        : 0;

      return {
        id: q.ExerciseID,
        title: q.Title,
        chapter: q.Lessons?.Chapters?.Title || 'Ch 1',
        timeLimit: q.TimeLimitMinutes,
        status: q.Status,
        config,
        studentCount: studentIds.size,
        attemptCount: attempts.length,
        averageScore: Number(averageScore.toFixed(1)),
        passRate: attempts.length ? Number(((passCount / attempts.length) * 100).toFixed(1)) : 0
      };
    });

    res.status(200).json({ success: true, data: formattedQuizzes });
  } catch (error) {
    console.error('Lỗi lấy danh sách Quiz:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const getTeacherQuizAttempts = async (req, res) => {
  try {
    const quizId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(quizId) || quizId <= 0) {
      return res.status(400).json({ success: false, message: 'ID bài kiểm tra không hợp lệ.' });
    }

    const quiz = await prisma.exercises.findFirst({
      where: {
        ExerciseID: quizId,
        Type: { in: ['Quiz', 'Practice'] },
        Lessons: { Chapters: { Courses: { InstructorID: req.user.userId } } }
      },
      select: { ExerciseID: true, MaxScore: true }
    });
    if (!quiz) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy bài kiểm tra thuộc khóa học của bạn.' });
    }

    const attempts = await prisma.testAttempts.findMany({
      where: { ExerciseID: quizId },
      orderBy: [{ StartTime: 'desc' }, { AttemptID: 'desc' }],
      include: {
        Users: { select: { FullName: true, Email: true, StudentID: true } },
        _count: { select: { Submissions: true } }
      }
    });

    return res.status(200).json({
      success: true,
      data: attempts.map((attempt) => ({
        id: attempt.AttemptID,
        studentName: attempt.Users.FullName || attempt.Users.Email,
        studentEmail: attempt.Users.Email,
        studentId: attempt.Users.StudentID,
        startedAt: attempt.StartTime,
        submittedAt: attempt.EndTime,
        totalScore: Number(attempt.TotalScore),
        maxScore: Number(quiz.MaxScore),
        gradingStatus: attempt.GradingStatus || 'Published',
        questionCount: attempt._count.Submissions
      }))
    });
  } catch (error) {
    console.error('Lỗi lấy danh sách lượt làm quiz:', error);
    return res.status(500).json({ success: false, message: 'Không thể tải danh sách lượt làm quiz.' });
  }
};

const getTeacherQuizAttemptDetail = async (req, res) => {
  try {
    const quizId = Number.parseInt(req.params.id, 10);
    const attemptId = Number.parseInt(req.params.attemptId, 10);
    if (
      !Number.isInteger(quizId) || quizId <= 0 ||
      !Number.isInteger(attemptId) || attemptId <= 0
    ) {
      return res.status(400).json({ success: false, message: 'ID bài kiểm tra hoặc lượt làm không hợp lệ.' });
    }

    const attempt = await prisma.testAttempts.findFirst({
      where: {
        AttemptID: attemptId,
        ExerciseID: quizId,
          Exercises: {
            Type: { in: ['Quiz', 'Practice'] },
            Lessons: { Chapters: { Courses: { InstructorID: req.user.userId } } }
          }
      },
      include: {
        Users: { select: { FullName: true, Email: true, StudentID: true } },
        Exercises: { select: { Title: true, MaxScore: true } },
        Submissions: {
          orderBy: { SubmissionID: 'asc' },
          include: {
            Answers: { select: { AnswerID: true, Content: true } },
            TestQuestions: {
              select: {
                Content: true,
                QuestionType: true,
                Points: true,
                Explanation: true,
                Answers: {
                  select: { AnswerID: true, Content: true, IsCorrect: true },
                  orderBy: { AnswerID: 'asc' }
                }
              }
            }
          }
        }
      }
    });
    if (!attempt) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy lượt làm thuộc bài kiểm tra của bạn.' });
    }

    const questions = attempt.Submissions.map((submission) => {
      let snapshot = null;
      let submittedValue = submission.CodeSubmitted;
      if (typeof submittedValue === 'string') {
        try {
          const parsed = JSON.parse(submittedValue);
          if (parsed && typeof parsed === 'object') {
            snapshot = parsed;
            submittedValue = parsed.answer ?? null;
          }
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error;
        }
      }

      return {
        question: snapshot?.question || submission.TestQuestions.Content,
        type: snapshot?.type || submission.TestQuestions.QuestionType,
        points: Number(submission.TestQuestions.Points),
        scoreEarned: Number(submission.ScoreEarned),
        isCorrect: submission.IsCorrect,
        selectedAnswer: submittedValue ?? submission.Answers?.Content ?? null,
        codeSubmitted: snapshot?.type === 'code' && typeof snapshot?.answer === 'string' ? snapshot.answer : null,
        testCases: snapshot?.type === 'code' && Array.isArray(snapshot?.testCases) ? snapshot.testCases : [],
        options: submission.TestQuestions.Answers.map((answer) => ({
          content: answer.Content,
          isCorrect: answer.IsCorrect,
          isSelected: answer.AnswerID === submission.Answers?.AnswerID ||
            (!submission.Answers && typeof submittedValue === 'string' && answer.Content === submittedValue)
        })),
        correctAnswers: submission.TestQuestions.Answers
          .filter((answer) => answer.IsCorrect)
          .map((answer) => answer.Content),
        explanation: submission.TestQuestions.Explanation
      };
    });

    return res.status(200).json({
      success: true,
      data: {
        attemptId: attempt.AttemptID,
        quizTitle: attempt.Exercises.Title,
        studentName: attempt.Users.FullName || attempt.Users.Email,
        studentEmail: attempt.Users.Email,
        studentId: attempt.Users.StudentID,
        startedAt: attempt.StartTime,
        submittedAt: attempt.EndTime,
        totalScore: Number(attempt.TotalScore),
        maxScore: Number(attempt.Exercises.MaxScore),
        gradingStatus: attempt.GradingStatus || 'Published',
        instructorFeedback: attempt.InstructorFeedback || '',
        questions
      }
    });
  } catch (error) {
    console.error('Lỗi lấy chi tiết lượt làm quiz:', error);
    return res.status(500).json({ success: false, message: 'Không thể tải chi tiết lượt làm quiz.' });
  }
};

// POST: TẠO BÀI KIỂM TRA MỚI
const createQuiz = async (req, res) => {
  try {
    const lessonId = Number(req.body?.lessonId);
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const requestedMaxAttempts = Number(req.body?.maxAttempts ?? 0);
    const maxAttempts = Number.isSafeInteger(requestedMaxAttempts) && requestedMaxAttempts >= 0 ? requestedMaxAttempts : 0;
    if (!Number.isSafeInteger(lessonId) || lessonId <= 0 || !title) {
      return res.status(400).json({ success: false, message: 'Bài học và tên bài kiểm tra là bắt buộc.' });
    }
    const lesson = await prisma.lessons.findFirst({
      where: {
        LessonID: lessonId,
        Chapters: { Courses: { InstructorID: req.user.userId } }
      },
      select: { LessonID: true }
    });
    if (!lesson) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy bài học thuộc khóa học của bạn.' });
    }

    const newQuiz = await prisma.exercises.create({
      data: {
        LessonID: lessonId,
        Title: title,
        Type: 'Quiz',
        TimeLimitMinutes: 15,
        DifficultyLevel: 2, // Mặc định Medium
        MaxScore: 10,
        Status: 'Draft',
        QuizConfig: JSON.stringify({
          questionCount: 0, passScore: 70, maxAttempts,
          openAt: null, closeAt: null, gradingMode: 'auto',
          types: { multipleChoice: 0, trueFalse: 0, fillIn: 0, essay: 0, code: 0 },
          tags: []
        })
      }
    });
    res.status(201).json({ success: true, data: newQuiz });
  } catch (error) {
    console.error('Lỗi tạo Quiz:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

// GET: LẤY DANH SÁCH SINH VIÊN ĐĂNG KÝ
const getEssayAttempts = async (req, res) => {
  try {
    const teacherId = req.user.userId;
    const attempts = await prisma.testAttempts.findMany({
      where: {
        GradingStatus: { in: ['Pending', 'PendingReview', 'Draft'] },
        Exercises: {
          Type: 'Quiz',
          Lessons: { Chapters: { Courses: { InstructorID: teacherId } } }
        },
        Submissions: {
          some: { TestQuestions: { QuestionType: 'essay' } }
        }
      },
      include: {
        Users: { select: { FullName: true, Email: true, StudentID: true } },
        Exercises: {
          select: {
            Title: true,
            MaxScore: true,
            Lessons: {
              select: {
                Title: true,
                Chapters: {
                  select: {
                    Title: true,
                    Courses: { select: { Title: true } }
                  }
                }
              }
            }
          }
        },
        Submissions: {
          where: { TestQuestions: { QuestionType: 'essay' } },
          orderBy: { SubmissionID: 'asc' },
          include: {
            TestQuestions: { select: { Content: true, Points: true } }
          }
        }
      },
      orderBy: { StartTime: 'asc' }
    });

    res.status(200).json({
      success: true,
      data: attempts.map((attempt) => ({
        attemptId: attempt.AttemptID,
        status: attempt.GradingStatus,
        submittedAt: attempt.EndTime || attempt.StartTime,
        currentScore: Number(attempt.TotalScore),
        maxScore: Number(attempt.Exercises.MaxScore) || 10,
        feedback: attempt.InstructorFeedback || '',
        student: {
          name: attempt.Users.FullName,
          email: attempt.Users.Email,
          studentId: attempt.Users.StudentID
        },
        quizTitle: attempt.Exercises.Title,
        courseName: attempt.Exercises.Lessons?.Chapters?.Courses?.Title || '',
        chapterName: attempt.Exercises.Lessons?.Chapters?.Title || '',
        lessonName: attempt.Exercises.Lessons?.Title || '',
        questions: attempt.Submissions.map((submission) => {
          let answer = submission.CodeSubmitted;
          if (typeof answer === 'string') {
            try {
              const snapshot = JSON.parse(answer);
              if (snapshot && typeof snapshot === 'object') answer = snapshot.answer ?? '';
            } catch (error) {
              if (!(error instanceof SyntaxError)) throw error;
            }
          }
          return {
            submissionId: submission.SubmissionID,
            question: submission.TestQuestions.Content,
            answer: typeof answer === 'string' ? answer : '',
            maxPoints: Number(submission.TestQuestions.Points),
            score: Number(submission.ScoreEarned)
          };
        })
      }))
    });
  } catch (error) {
    console.error('Lỗi lấy danh sách bài tự luận chờ chấm:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const gradeEssayAttempt = async (req, res) => {
  try {
    const teacherId = req.user.userId;
    const attemptId = Number.parseInt(req.params.attemptId, 10);
    const { action, feedback, questions } = req.body;

    if (!Number.isInteger(attemptId) || attemptId <= 0) {
      return res.status(400).json({ success: false, message: 'Lượt làm bài không hợp lệ' });
    }
    if (!['Draft', 'Published'].includes(action) || typeof feedback !== 'string' || !Array.isArray(questions)) {
      return res.status(400).json({ success: false, message: 'Dữ liệu chấm bài không hợp lệ' });
    }

    const attempt = await prisma.testAttempts.findFirst({
      where: {
        AttemptID: attemptId,
        GradingStatus: { in: ['Pending', 'PendingReview', 'Draft'] },
        Exercises: {
          Type: 'Quiz',
          Lessons: { Chapters: { Courses: { InstructorID: teacherId } } }
        },
        Submissions: { some: { TestQuestions: { QuestionType: 'essay' } } }
      },
      include: {
        Exercises: {
          select: {
            Title: true,
            TopicID: true,
            MaxScore: true,
            QuizConfig: true,
            Lessons: { select: { Chapters: { select: { CourseID: true } } } }
          }
        },
        Submissions: {
          include: { TestQuestions: { select: { QuestionType: true, Points: true, TopicID: true } } }
        }
      }
    });

    if (!attempt) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy lượt tự luận cần chấm' });
    }

    const essaySubmissions = attempt.Submissions.filter(
      (submission) => submission.TestQuestions.QuestionType === 'essay'
    );
    const submittedGrades = new Map();
    for (const grade of questions) {
      const submissionId = Number(grade.submissionId);
      const score = Number(grade.score);
      const submission = essaySubmissions.find((item) => item.SubmissionID === submissionId);
      if (
        !submission ||
        submittedGrades.has(submissionId) ||
        !Number.isFinite(score) ||
        score < 0 ||
        score > Number(submission.TestQuestions.Points)
      ) {
        return res.status(400).json({ success: false, message: 'Điểm câu tự luận không hợp lệ' });
      }
      submittedGrades.set(submissionId, score);
    }

    if (action === 'Published' && essaySubmissions.some((submission) => !submittedGrades.has(submission.SubmissionID))) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập điểm cho tất cả câu tự luận trước khi công bố' });
    }

    const savedAttempt = await prisma.$transaction(async (tx) => {
      for (const [submissionId, score] of submittedGrades) {
        const submission = essaySubmissions.find((item) => item.SubmissionID === submissionId);
        await tx.submissions.update({
          where: { SubmissionID: submissionId },
          data: {
            ScoreEarned: score,
            IsCorrect: score >= Number(submission.TestQuestions.Points)
          }
        });
      }

      const updatedSubmissions = submittedGrades.size
        ? await tx.submissions.findMany({
            where: { AttemptID: attemptId },
            include: { TestQuestions: { select: { Points: true } } }
          })
        : attempt.Submissions;
      const totalPossiblePoints = updatedSubmissions.reduce(
        (sum, submission) => sum + Number(submission.TestQuestions.Points),
        0
      );
      const earnedPoints = updatedSubmissions.reduce(
        (sum, submission) => sum + Number(submission.ScoreEarned),
        0
      );
      const maxScore = Number(attempt.Exercises.MaxScore) || 10;
      const totalScore = totalPossiblePoints > 0
        ? Number(((earnedPoints / totalPossiblePoints) * maxScore).toFixed(2))
        : 0;

      if (action === 'Published' && essaySubmissions.length > 0) {
        const essayTopicId = attempt.Exercises.TopicID || essaySubmissions[0].TestQuestions.TopicID;
        const essayPossible = essaySubmissions.reduce((s, item) => s + Number(item.TestQuestions.Points), 0);
        const essayEarned = essaySubmissions.reduce((s, item) => s + Number(submittedGrades.get(item.SubmissionID) || 0), 0);
        const essayCorrect = essaySubmissions.filter(
          (item) => Number(submittedGrades.get(item.SubmissionID) || 0) >= Number(item.TestQuestions.Points) * 0.5
        ).length;
        if (essayTopicId && essayPossible > 0) {
          await updateTopicProgress(tx, {
            userId: attempt.UserID,
            topicId: essayTopicId,
            attempted: essaySubmissions.length,
            correct: essayCorrect,
            averageScore: (essayEarned / essayPossible) * 100
          });
        }
      }

      return tx.testAttempts.update({
        where: { AttemptID: attemptId },
        data: {
          TotalScore: totalScore,
          InstructorFeedback: feedback,
          GradingStatus: action
        },
        select: { AttemptID: true, TotalScore: true, GradingStatus: true }
      });
    });

    if (action === 'Published') {
      const courseId = attempt.Exercises?.Lessons?.Chapters?.CourseID;
      await prisma.notifications.create({
        data: {
          UserID: attempt.UserID,
          Title: `Đã có điểm bài tự luận: ${attempt.Exercises?.Title || 'Bài kiểm tra'}`,
          Message: `Giảng viên đã chấm xong bài làm của bạn (Điểm: ${Number(savedAttempt.TotalScore)}/${Number(attempt.Exercises?.MaxScore) || 10}).`,
          NotificationType: 'Quiz',
          ActionLabel: 'Xem kết quả',
          ActionUrl: '/student/analytics'
        }
      }).catch((notifError) => console.error('Lỗi gửi thông báo chấm tự luận:', notifError));

      if (courseId) {
        await syncCourseCompletion(prisma, attempt.UserID, courseId).catch((compError) =>
          console.error('Lỗi đồng bộ hoàn thành khóa học sau chấm tự luận:', compError)
        );
      }
    }

    res.status(200).json({
      success: true,
      message: action === 'Published' ? 'Đã công bố kết quả chấm bài' : 'Đã lưu bản nháp chấm bài',
      data: {
        attemptId: savedAttempt.AttemptID,
        totalScore: Number(savedAttempt.TotalScore),
        gradingStatus: savedAttempt.GradingStatus
      }
    });
  } catch (error) {
    console.error('Lỗi lưu kết quả chấm tự luận:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const saveAttemptNote = async (req, res) => {
  try {
    const attemptId = Number.parseInt(req.params.attemptId, 10);
    const note = typeof req.body?.note === 'string' ? req.body.note : '';
    if (!Number.isInteger(attemptId) || attemptId <= 0) {
      return res.status(400).json({ success: false, message: 'ID lượt làm không hợp lệ.' });
    }

    const attempt = await prisma.testAttempts.findFirst({
      where: {
        AttemptID: attemptId,
        Exercises: {
          Lessons: { Chapters: { Courses: { InstructorID: req.user.userId } } }
        }
      },
      select: { AttemptID: true }
    });
    if (!attempt) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy lượt làm thuộc khóa học của bạn.' });
    }

    await prisma.testAttempts.update({
      where: { AttemptID: attemptId },
      data: { InstructorFeedback: note }
    });

    return res.status(200).json({ success: true, message: 'Đã lưu ghi chú cho sinh viên.' });
  } catch (error) {
    console.error('Lỗi lưu ghi chú giảng viên:', error);
    return res.status(500).json({ success: false, message: 'Không thể lưu ghi chú.' });
  }
};

module.exports = { getTeacherQuizzes, getTeacherQuizAttempts, getTeacherQuizAttemptDetail, createQuiz, getEssayAttempts, gradeEssayAttempt, saveAttemptNote };
