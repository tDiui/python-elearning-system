const { prisma, Prisma } = require('./student.shared');
const { syncCourseCompletion } = require('../../utils/courseCompletion');
const { updateTopicProgress } = require('../../services/learningProgressService');
const { runPythonTests } = require('./student.exercise');

const getStudentQuizzes = async (req, res) => {
  try {
    const studentId = req.user.userId;
    const enrollments = await prisma.enrollments.findMany({
      where: {
        UserID: studentId,
        Status: 'Active',
        Courses: { Status: 'Published' }
      },
      select: { CourseID: true }
    });
    const courseIds = enrollments.map((enrollment) => enrollment.CourseID);

    if (!courseIds.length) {
      return res.status(200).json({ success: true, data: [] });
    }

    const quizzes = await prisma.exercises.findMany({
      where: {
        Type: 'Quiz',
        Status: 'Published',
        Lessons: {
          Status: 'Published',
          Chapters: {
            CourseID: { in: courseIds },
            Courses: { Status: 'Published' }
          }
        }
      },
      select: {
        ExerciseID: true,
        Title: true,
        TimeLimitMinutes: true,
        QuizConfig: true,
        Lessons: {
          select: {
            Chapters: {
              select: {
                Title: true,
                Courses: { select: { Title: true } }
              }
            }
          }
        }
      },
      orderBy: { ExerciseID: 'asc' }
    });

    const attempts = quizzes.length
      ? await prisma.testAttempts.findMany({
          where: {
            UserID: studentId,
            ExerciseID: { in: quizzes.map((quiz) => quiz.ExerciseID) }
          },
          select: { ExerciseID: true }
        })
      : [];
    const attemptsByQuiz = new Map();
    for (const attempt of attempts) {
      attemptsByQuiz.set(
        attempt.ExerciseID,
        (attemptsByQuiz.get(attempt.ExerciseID) || 0) + 1
      );
    }

    const data = quizzes.map((quiz) => {
      const config = quiz.QuizConfig ? JSON.parse(quiz.QuizConfig) : {};
      const questions = Array.isArray(config.questions) ? config.questions : [];
      const tags = Array.isArray(config.tags)
        ? config.tags.filter((tag) => typeof tag === 'string' && tag.trim())
        : [];

      return {
        id: quiz.ExerciseID,
        title: quiz.Title,
        courseName: quiz.Lessons?.Chapters?.Courses?.Title || '',
        chapterName: quiz.Lessons?.Chapters?.Title || '',
        tags,
        questionCount: questions.length,
        timeLimit: quiz.TimeLimitMinutes,
        passScore: typeof config.passScore === 'number' && Number.isFinite(config.passScore) ? config.passScore : null,
        maxScore: 10,
        attemptCount: attemptsByQuiz.get(quiz.ExerciseID) || 0,
        maxAttempts: (() => {
          const maxAttempts = Number(config.maxAttempts);
          return Number.isInteger(maxAttempts) && maxAttempts >= 0 ? maxAttempts : 0;
        })()
      };
    });

    res.status(200).json({ success: true, data });
  } catch (error) {
    console.error('Lỗi lấy danh sách bài kiểm tra học viên:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const getStudentQuiz = async (req, res) => {
  try {
    const studentId = req.user.userId;
    const quizId = Number.parseInt(req.params.id, 10);

    if (!Number.isInteger(quizId) || quizId <= 0) {
      return res.status(400).json({ success: false, message: 'ID bài kiểm tra không hợp lệ' });
    }

    const enrollments = await prisma.enrollments.findMany({
      where: {
        UserID: studentId,
        Status: 'Active',
        Courses: { Status: 'Published' }
      },
      select: { CourseID: true }
    });
    const courseIds = enrollments.map((enrollment) => enrollment.CourseID);

    if (!courseIds.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy bài kiểm tra' });
    }

    const quiz = await prisma.exercises.findFirst({
      where: {
        ExerciseID: quizId,
        Type: 'Quiz',
        Status: 'Published',
        Lessons: {
          Status: 'Published',
          Chapters: {
            CourseID: { in: courseIds },
            Courses: { Status: 'Published' }
          }
        }
      },
      select: {
        ExerciseID: true,
        Title: true,
        TimeLimitMinutes: true,
        QuizConfig: true,
        Lessons: {
          select: {
            Chapters: {
              select: {
                Title: true,
                Courses: { select: { Title: true } }
              }
            }
          }
        }
      }
    });

    if (!quiz) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy bài kiểm tra' });
    }

    const config = quiz.QuizConfig ? JSON.parse(quiz.QuizConfig) : {};
    const questions = Array.isArray(config.questions) ? config.questions : [];
    const maxAttemptsValue = Number(config.maxAttempts);
    const maxAttempts = Number.isInteger(maxAttemptsValue) && maxAttemptsValue >= 0
      ? maxAttemptsValue
      : 0;
    const [attemptCount, lastAttempt] = await Promise.all([
      prisma.testAttempts.count({
        where: { ExerciseID: quizId, UserID: studentId }
      }),
      prisma.testAttempts.findFirst({
        where: { ExerciseID: quizId, UserID: studentId },
        orderBy: { StartTime: 'desc' },
        select: { AttemptID: true, TotalScore: true, GradingStatus: true, EndTime: true }
      })
    ]);
    const remainingAttempts = maxAttempts > 0 ? Math.max(0, maxAttempts - attemptCount) : null;
    const lastScore = Number(lastAttempt?.TotalScore) || 0;
    const gradingStatus = lastAttempt?.GradingStatus || 'Published';

    const openAt = typeof config.openAt === 'string' && config.openAt ? config.openAt : null;
    const closeAt = typeof config.closeAt === 'string' && config.closeAt ? config.closeAt : null;
    const gradingMode = config.gradingMode === 'manual' ? 'manual' : 'auto';
    const now = Date.now();
    if (openAt && now < new Date(openAt).getTime()) {
      return res.status(403).json({ success: false, message: 'Bài kiểm tra chưa đến thời gian mở. Vui lòng quay lại sau.', code: 'E1' });
    }
    if (closeAt && now > new Date(closeAt).getTime()) {
      return res.status(403).json({ success: false, message: 'Bài kiểm tra đã quá thời gian đóng.', code: 'E2' });
    }

    res.status(200).json({
      success: true,
      data: {
        id: quiz.ExerciseID,
        title: quiz.Title,
        courseName: quiz.Lessons?.Chapters?.Courses?.Title || '',
        chapterName: quiz.Lessons?.Chapters?.Title || '',
        timeLimit: quiz.TimeLimitMinutes,
        maxScore: 10,
        passScore: typeof config.passScore === 'number' && Number.isFinite(config.passScore) ? config.passScore : null,
        maxAttempts,
        attemptCount,
        remainingAttempts,
        openAt,
        closeAt,
        gradingMode,
        lastAttempt: lastAttempt ? {
          attemptId: lastAttempt.AttemptID,
          scoreEarned: lastScore,
          percentage: Math.min(Number(((lastScore / 10) * 100).toFixed(2)), 100),
          gradingStatus,
          submittedAt: lastAttempt.EndTime
        } : null,
        questions: questions.map((question) => ({
          id: String(question.id),
          type: question.type,
          text: question.text,
          points: Number(question.points) || 0,
          options: Array.isArray(question.options)
            ? question.options.map((option) => ({
                id: String(option.id),
                text: option.text
              }))
            : [],
          starterCode: question.type === 'code' && typeof question.starterCode === 'string' ? question.starterCode : undefined,
          testCases: question.type === 'code' && Array.isArray(question.testCases)
            ? question.testCases
                .filter((testCase) => testCase?.hidden !== true)
                .map((testCase) => ({
                  input: typeof testCase?.input === 'string' ? testCase.input : '',
                  expectedOutput: typeof testCase?.expected === 'string' ? testCase.expected : ''
                }))
            : []
        }))
      }
    });
  } catch (error) {
    console.error('Lỗi lấy chi tiết bài kiểm tra học viên:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const submitStudentQuiz = async (req, res) => {
  try {
    const studentId = req.user.userId;
    const quizId = Number.parseInt(req.params.id, 10);
    const { answers, timeSpentSeconds } = req.body;
    const safeSeconds = Math.min(7200, Math.max(0, Math.round(Number(timeSpentSeconds) || 0)));

    if (!Number.isInteger(quizId) || quizId <= 0 || !Array.isArray(answers)) {
      return res.status(400).json({ success: false, message: 'Dữ liệu nộp bài không hợp lệ' });
    }

    const enrollments = await prisma.enrollments.findMany({
      where: {
        UserID: studentId,
        Status: 'Active',
        Courses: { Status: 'Published' }
      },
      select: { CourseID: true }
    });
    const courseIds = enrollments.map((enrollment) => enrollment.CourseID);

    const quiz = courseIds.length
      ? await prisma.exercises.findFirst({
          where: {
            ExerciseID: quizId,
            Type: 'Quiz',
            Status: 'Published',
            Lessons: {
              Status: 'Published',
              Chapters: {
                CourseID: { in: courseIds },
                Courses: { Status: 'Published' }
              }
            }
          },
          select: {
            ExerciseID: true,
            LessonID: true,
            TopicID: true,
            MaxScore: true,
            TimeLimitMinutes: true,
            QuizConfig: true,
            Lessons: {
              select: {
                Title: true,
                Chapters: { select: { CourseID: true, Title: true } },
                LessonTopics: { select: { TopicID: true } }
              }
            }
          }
        })
      : null;

    if (!quiz) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy bài kiểm tra' });
    }

    const config = quiz.QuizConfig ? JSON.parse(quiz.QuizConfig) : {};
    const questions = Array.isArray(config.questions) ? config.questions : [];
    const openAt = typeof config.openAt === 'string' && config.openAt ? config.openAt : null;
    const closeAt = typeof config.closeAt === 'string' && config.closeAt ? config.closeAt : null;
    const gradingMode = config.gradingMode === 'manual' ? 'manual' : 'auto';
    const now = Date.now();
    if (openAt && now < new Date(openAt).getTime()) {
      return res.status(403).json({ success: false, message: 'Bài kiểm tra chưa đến thời gian mở. Vui lòng quay lại sau.', code: 'E1' });
    }
    if (closeAt && now > new Date(closeAt).getTime()) {
      return res.status(403).json({ success: false, message: 'Bài kiểm tra đã quá thời gian đóng.', code: 'E2' });
    }

    if (!questions.length) {
      return res.status(409).json({ success: false, message: 'Bài kiểm tra chưa có câu hỏi' });
    }

    const maxAttemptsValue = Number(config.maxAttempts);
    const maxAttempts = Number.isInteger(maxAttemptsValue) && maxAttemptsValue >= 0
      ? maxAttemptsValue
      : 0;
    if (maxAttempts > 0) {
      const attemptCount = await prisma.testAttempts.count({
        where: { ExerciseID: quiz.ExerciseID, UserID: studentId }
      });
      if (attemptCount >= maxAttempts) {
        return res.status(403).json({
          success: false,
          message: `Bạn đã hết ${maxAttempts} lượt làm bài kiểm tra này`
        });
      }
    }

    const answersByQuestion = new Map(
      answers.map((answer) => [String(answer.questionId), answer.value])
    );
    const questionIds = questions.map((question) => String(question.id));

    if (
      answersByQuestion.size !== answers.length ||
      answersByQuestion.size !== questions.length ||
      questionIds.some((questionId) => !answersByQuestion.has(questionId)) ||
      new Set(questionIds).size !== questionIds.length
    ) {
      return res.status(400).json({ success: false, message: 'Vui lòng trả lời đầy đủ câu hỏi' });
    }

    let pointsEarned = 0;
    let totalPoints = 0;
    const gradedAnswers = [];

    for (const question of questions) {
      const answer = answersByQuestion.get(String(question.id));
      const points = Number(question.points);
      if (!Number.isFinite(points) || points < 0) {
        return res.status(409).json({ success: false, message: 'Cấu hình điểm của bài kiểm tra không hợp lệ' });
      }

      totalPoints += points;
      let isCorrect = false;
      let selectedAnswerContent = null;
      let codeTestResults = [];

      if (question.type === 'multipleChoice') {
        const selectedOption = answer === null
          ? null
          : Array.isArray(question.options)
          ? question.options.find((option) => String(option.id) === String(answer))
          : null;
        if (answer !== null && !selectedOption) {
          return res.status(400).json({ success: false, message: 'Đáp án gửi lên không hợp lệ' });
        }
        isCorrect = selectedOption?.isCorrect === true;
        selectedAnswerContent = selectedOption?.text ?? null;
      } else if (question.type === 'trueFalse') {
        if (answer !== null && typeof answer !== 'boolean') {
          return res.status(400).json({ success: false, message: 'Đáp án đúng/sai không hợp lệ' });
        }
        if (typeof question.correctAnswer !== 'boolean') {
          return res.status(400).json({ success: false, message: 'Đáp án đúng/sai không hợp lệ' });
        }
        isCorrect = answer === question.correctAnswer;
        selectedAnswerContent = answer;
      } else if (question.type === 'fillIn') {
        if (answer !== null && typeof answer !== 'string') {
          return res.status(400).json({ success: false, message: 'Đáp án điền vào không hợp lệ' });
        }
        if (typeof question.correctAnswer !== 'string') {
          return res.status(400).json({ success: false, message: 'Đáp án điền vào không hợp lệ' });
        }
        isCorrect = typeof answer === 'string' &&
          answer.trim().toLocaleLowerCase() === question.correctAnswer.trim().toLocaleLowerCase();
        selectedAnswerContent = answer;
      } else if (question.type === 'essay') {
        if (answer !== null && typeof answer !== 'string') {
          return res.status(400).json({ success: false, message: 'Câu trả lời tự luận không hợp lệ' });
        }
        selectedAnswerContent = answer;
      } else if (question.type === 'code') {
        if (typeof answer !== 'string' || !answer.trim()) {
          return res.status(400).json({ success: false, message: 'Vui lòng nhập code cho câu hỏi này' });
        }
        const serverTestCases = Array.isArray(question.testCases)
          ? question.testCases.map((testCase) => ({
              ...testCase,
              expected: typeof testCase?.expected === 'string'
                ? testCase.expected
                : typeof testCase?.expectedOutput === 'string'
                  ? testCase.expectedOutput
                  : ''
            }))
          : [];
        const results = await runPythonTests(answer, serverTestCases);
        codeTestResults = results.map((testCase, testCaseIndex) => ({
          input: typeof testCase?.input === 'string' ? testCase.input : '',
          expected: typeof testCase?.expected === 'string' ? testCase.expected : '',
          actual: typeof testCase?.actual === 'string' ? testCase.actual : '',
          status: typeof testCase?.status === 'string' ? testCase.status : testCase?.passed ? 'Pass' : 'Fail',
          passed: testCase?.passed === true,
          hidden: serverTestCases[testCaseIndex]?.hidden === true
        }));
        isCorrect = codeTestResults.length > 0 && codeTestResults.every((item) => item.passed);
        selectedAnswerContent = answer;
      } else {
        return res.status(409).json({ success: false, message: 'Bài kiểm tra có loại câu hỏi chưa được hỗ trợ' });
      }

      if (isCorrect) pointsEarned += points;
      gradedAnswers.push({
        question,
        answer,
        isCorrect,
        pointsEarned: isCorrect ? points : 0,
        selectedAnswerContent,
        codeTestResults
      });
    }

    if (totalPoints <= 0) {
      return res.status(409).json({ success: false, message: 'Bài kiểm tra chưa có tổng điểm hợp lệ' });
    }

    const percentage = Number(((pointsEarned / totalPoints) * 100).toFixed(2));
    const maxScore = 10;
    const scoreEarned = Number(((maxScore * percentage) / 100).toFixed(2));
    const hasEssay = gradedAnswers.some((item) => item.question.type === 'essay');
    const passScore = typeof config.passScore === 'number' && Number.isFinite(config.passScore)
      ? config.passScore
      : null;
    const isManualGrading = gradingMode === 'manual';
    const passed = isManualGrading ? null : (passScore !== null ? percentage >= passScore : false);
    const submittedAt = new Date();
    const courseId = quiz.Lessons?.Chapters?.CourseID;

    if (!courseId || !courseIds.includes(courseId)) {
      return res.status(409).json({ success: false, message: 'Không xác định được khóa học của bài kiểm tra' });
    }

    const createQuizAttempt = () => prisma.$transaction(async (tx) => {
      const activeAttempt = await tx.testAttempts.findFirst({
        where: { ExerciseID: quiz.ExerciseID, UserID: studentId, EndTime: null },
        orderBy: { AttemptID: 'desc' },
        select: { AttemptID: true, StartTime: true }
      });
      const timeLimitMinutes = Number(quiz.TimeLimitMinutes) || 0;
      if (timeLimitMinutes > 0 && activeAttempt?.StartTime) {
        const elapsedMs = submittedAt.getTime() - new Date(activeAttempt.StartTime).getTime();
        const graceMs = (timeLimitMinutes * 60 + 90) * 1000;
        if (elapsedMs > graceMs) {
          const timeoutError = new Error('Đã quá thời gian làm bài, hệ thống không thể ghi nhận lượt nộp này.');
          timeoutError.statusCode = 409;
          throw timeoutError;
        }
      }
      const attemptCount = await tx.testAttempts.count({
        where: { ExerciseID: quiz.ExerciseID, UserID: studentId }
      });
      if (maxAttempts > 0 && attemptCount >= maxAttempts) {
        const limitError = new Error(`Bạn đã hết ${maxAttempts} lượt làm bài kiểm tra này`);
        limitError.status = 403;
        throw limitError;
      }

      let topicId = quiz.TopicID || quiz.Lessons?.LessonTopics[0]?.TopicID;
      const chapterTopicName = (quiz.Lessons?.Chapters?.Title || 'General Programming').slice(0, 150);

      if (!topicId) {
        const topic = await tx.knowledgeTopics.findFirst({
          where: { CourseID: courseId, TopicName: chapterTopicName },
          select: { TopicID: true }
        });
        topicId = topic?.TopicID;
      }

      if (!topicId) {
        const topic = await tx.knowledgeTopics.create({
          data: {
            CourseID: courseId,
            TopicName: chapterTopicName,
            Description: quiz.Lessons?.Title || 'Chủ đề của bài kiểm tra'
          },
          select: { TopicID: true }
        });
        topicId = topic.TopicID;
      }

      const questionSubmissions = [];
      const usedQuestionIds = new Set();
      const questionRecords = await tx.testQuestions.findMany({
        where: { ExerciseID: quiz.ExerciseID },
        include: { Answers: { select: { AnswerID: true, Content: true, IsCorrect: true } } },
        orderBy: { QuestionID: 'asc' }
      });

      for (const item of gradedAnswers) {
        const question = item.question;
        const questionData = {
          Content: String(question.text || ''),
          QuestionType: question.type,
          Points: Number(question.points),
          TopicID: topicId
        };
        let databaseQuestion = questionRecords.find((record) =>
          !usedQuestionIds.has(record.QuestionID) &&
          record.Content === questionData.Content &&
          record.QuestionType === questionData.QuestionType &&
          Number(record.Points) === questionData.Points
        );

        if (!databaseQuestion) {
          databaseQuestion = await tx.testQuestions.create({
            data: {
              ExerciseID: quiz.ExerciseID,
              ...questionData
            },
            include: { Answers: { select: { AnswerID: true, Content: true, IsCorrect: true } } }
          });
          questionRecords.push(databaseQuestion);
        }
        usedQuestionIds.add(databaseQuestion.QuestionID);

        const answerEntries = question.type === 'multipleChoice'
          ? (Array.isArray(question.options) ? question.options : []).map((option) => ({
              key: String(option.id),
              content: String(option.text || ''),
              isCorrect: option.isCorrect === true
            }))
          : question.type === 'trueFalse'
            ? [
                { key: 'true', content: 'Đúng', isCorrect: question.correctAnswer === true },
                { key: 'false', content: 'Sai', isCorrect: question.correctAnswer === false }
              ]
            : question.type === 'fillIn'
              ? [{ key: 'correct', content: String(question.correctAnswer), isCorrect: true }]
              : [];
        const usedAnswerIds = new Set();
        const databaseAnswerIds = new Map();

        for (const entry of answerEntries) {
          let savedAnswer = databaseQuestion.Answers.find((existingAnswer) =>
            !usedAnswerIds.has(existingAnswer.AnswerID) &&
            existingAnswer.Content === entry.content &&
            existingAnswer.IsCorrect === entry.isCorrect
          );
          if (!savedAnswer) {
            savedAnswer = await tx.answers.create({
              data: {
                QuestionID: databaseQuestion.QuestionID,
                Content: entry.content,
                IsCorrect: entry.isCorrect
              },
              select: { AnswerID: true }
            });
            databaseQuestion.Answers.push({
              ...savedAnswer,
              Content: entry.content,
              IsCorrect: entry.isCorrect
            });
          }
          usedAnswerIds.add(savedAnswer.AnswerID);
          databaseAnswerIds.set(entry.key, savedAnswer.AnswerID);
        }

        let selectedAnswerId = null;
        if (question.type === 'multipleChoice' && item.answer !== null) {
          selectedAnswerId = databaseAnswerIds.get(String(item.answer));
        } else if (question.type === 'trueFalse' && item.answer !== null) {
          selectedAnswerId = databaseAnswerIds.get(String(item.answer));
        }

        questionSubmissions.push({
          QuestionID: databaseQuestion.QuestionID,
          SelectedAnswerID: selectedAnswerId || null,
          CodeSubmitted: JSON.stringify({
            question: String(question.text || ''),
            type: question.type,
            answer: item.selectedAnswerContent,
            testCases: question.type === 'code' ? item.codeTestResults : []
          }),
          IsCorrect: item.isCorrect,
          ScoreEarned: item.pointsEarned
        });
      }

      await tx.exercises.update({
        where: { ExerciseID: quiz.ExerciseID },
        data: { MaxScore: maxScore, TopicID: topicId }
      });

      const startedAt = activeAttempt?.StartTime
        ? new Date(activeAttempt.StartTime)
        : new Date(submittedAt.getTime() - safeSeconds * 1000);
      const attempt = await tx.testAttempts.create({
        data: {
          UserID: studentId,
          ExerciseID: quiz.ExerciseID,
          StartTime: startedAt,
          EndTime: submittedAt,
          TotalScore: scoreEarned,
          GradingStatus: isManualGrading || hasEssay ? 'PendingReview' : 'Published'
        }
      });

      for (const submission of questionSubmissions) {
        await tx.submissions.create({
          data: {
            AttemptID: attempt.AttemptID,
            ...submission
          }
        });
      }

      await tx.learningActivities.create({
        data: {
          UserID: studentId,
          CourseID: courseId,
          LessonID: quiz.LessonID,
          ExerciseID: quiz.ExerciseID,
          ActionType: 'Submit Quiz',
          TimeSpentSeconds: safeSeconds,
          Score: scoreEarned,
          IsCompleted: true
        }
      });

      const scoredAnswers = gradedAnswers.filter((item) => item.question.type !== 'essay');
      const scoredPoints = scoredAnswers.reduce(
        (sum, item) => sum + Number(item.question.points),
        0
      );
      if (scoredAnswers.length > 0 && scoredPoints > 0) {
        const correctPoints = scoredAnswers.reduce(
          (sum, item) => sum + (item.isCorrect ? Number(item.question.points) : 0),
          0
        );
        const correctCount = scoredAnswers.filter((item) => item.isCorrect).length;
        await updateTopicProgress(tx, {
          userId: studentId,
          topicId,
          attempted: scoredAnswers.length,
          correct: correctCount,
          averageScore: (correctPoints / scoredPoints) * 100,
          attemptedAt: submittedAt
        });
      }

      await tx.learningPathItems.updateMany({
        where: {
          TargetExerciseID: quiz.ExerciseID,
          LearningPaths: {
            is: { UserID: studentId, CourseID: courseId, Status: 'Active' }
          }
        },
        data: { IsCompleted: true }
      });

      return attempt;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    let result;
    for (let retry = 0; retry < 3; retry += 1) {
      try {
        result = await createQuizAttempt();
        break;
      } catch (transactionError) {
        if (transactionError.code !== 'P2034' || retry === 2) throw transactionError;
      }
    }

    const courseCompletion = await syncCourseCompletion(prisma, studentId, courseId);
    const pendingReview = isManualGrading || hasEssay;
    res.status(200).json({
      success: true,
      data: {
        attemptId: result.AttemptID,
        pendingReview,
        gradingMode,
        gradingStatus: pendingReview ? 'PendingReview' : 'Published',
        ...(pendingReview ? {} : {
          pointsEarned,
          totalPoints,
          percentage,
          maxScore,
          scoreEarned,
          passScore,
          passed
        }),
        courseCompletion
      }
    });
  } catch (error) {
    if (error.status === 403) {
      return res.status(403).json({ success: false, message: error.message });
    }
    console.error('Lỗi nộp bài kiểm tra học viên:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const getStudentResults = async (req, res) => {
  try {
    const studentId = req.user.userId;
    const exerciseId = Number.parseInt(req.query.exerciseId, 10);
    const where = { UserID: studentId };
    if (Number.isInteger(exerciseId) && exerciseId > 0) where.ExerciseID = exerciseId;

    const [attempts, rawStudyActivities, clockRows] = await Promise.all([
      prisma.testAttempts.findMany({
        where,
        include: {
          Exercises: {
            select: {
              ExerciseID: true,
              Title: true,
              Type: true,
              MaxScore: true,
              QuizConfig: true,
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
          Submissions: { select: { IsCorrect: true } }
        },
        orderBy: { StartTime: 'desc' }
      }),
      where.ExerciseID
        ? Promise.resolve([])
        : prisma.learningActivities.findMany({
            where: {
              UserID: studentId,
              ExerciseID: null,
              TimeSpentSeconds: { gt: 0 }
            },
            include: { Lessons: { select: { Title: true } } },
            orderBy: { CreatedAt: 'desc' }
          }),
      prisma.$queryRaw`SELECT SYSDATETIME() AS localNow, SYSUTCDATETIME() AS utcNow`
    ]);
    const dbOffsetMs = clockRows?.[0]
      ? Math.round((new Date(clockRows[0].localNow).getTime() - new Date(clockRows[0].utcNow).getTime()) / 60000) * 60000
      : 0;
    const studyLogs = rawStudyActivities.map((act) => ({
      id: Number(act.ActivityID),
      date: new Date(new Date(act.CreatedAt).getTime() - dbOffsetMs),
      timeSpentSeconds: Number(act.TimeSpentSeconds) || 0,
      title: act.Lessons?.Title || 'Bài học'
    }));

    const results = attempts.map((attempt) => {
      const exercise = attempt.Exercises;
      const isQuiz = exercise.Type === 'Quiz';
      const gradingStatus = isQuiz ? attempt.GradingStatus : null;
      const awaitingEssayGrade = isQuiz && ['Pending', 'PendingReview', 'Draft'].includes(gradingStatus);
      const configuredMaxScore = Number(exercise.MaxScore) || 10;
      const rawScore = Number(attempt.TotalScore) || 0;
      const isLegacyHundredPointQuiz = isQuiz && rawScore > 10;
      const maxScore = isQuiz ? 10 : configuredMaxScore;
      const score = awaitingEssayGrade ? null : isLegacyHundredPointQuiz
        ? Number((rawScore / 10).toFixed(2))
        : rawScore;
      const percentage = awaitingEssayGrade ? null : isLegacyHundredPointQuiz
        ? Math.min(rawScore, 100)
        : maxScore > 0
          ? Math.min(Number(((score / maxScore) * 100).toFixed(2)), 100)
          : 0;
      let passed = null;

      if (awaitingEssayGrade) {
        passed = null;
      } else if (isQuiz) {
        const config = exercise.QuizConfig ? JSON.parse(exercise.QuizConfig) : {};
        const passScore = typeof config.passScore === 'number' && Number.isFinite(config.passScore)
          ? config.passScore
          : null;
        if (passScore !== null) passed = percentage >= passScore;
      } else if (attempt.Submissions.length) {
        passed = attempt.Submissions.some((submission) => submission.IsCorrect);
      }

      return {
        attemptId: attempt.AttemptID,
        exerciseId: exercise.ExerciseID,
        title: exercise.Title,
        type: isQuiz ? 'Quiz' : 'Practice',
        courseName: exercise.Lessons?.Chapters?.Courses?.Title || '',
        chapterName: exercise.Lessons?.Chapters?.Title || '',
        lessonName: exercise.Lessons?.Title || '',
        startTime: attempt.StartTime,
        endTime: attempt.EndTime,
        score,
        maxScore,
        percentage,
        passed,
        gradingStatus,
        instructorFeedback: attempt.InstructorFeedback || ''
      };
    });
    const visibleResults = results.filter((result) => result.percentage !== null);
    const scoredResults = visibleResults.filter((result) => result.passed !== null);
    const passedCount = scoredResults.filter((result) => result.passed).length;

    res.status(200).json({
      success: true,
      data: {
        summary: {
          attemptCount: results.length,
          averagePercentage: visibleResults.length
            ? Number((visibleResults.reduce((sum, result) => sum + result.percentage, 0) / visibleResults.length).toFixed(1))
            : 0,
          passedCount,
          passRate: scoredResults.length
            ? Number(((passedCount / scoredResults.length) * 100).toFixed(1))
            : 0
        },
        results,
        studyLogs
      }
    });
  } catch (error) {
    console.error('Lỗi lấy kết quả học tập:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const getStudentQuizResultDetail = async (req, res) => {
  try {
    const studentId = req.user.userId;
    const attemptId = Number.parseInt(req.params.attemptId, 10);

    if (!Number.isInteger(attemptId) || attemptId <= 0) {
      return res.status(400).json({ success: false, message: 'Lượt làm bài không hợp lệ' });
    }

    const attempt = await prisma.testAttempts.findFirst({
      where: { AttemptID: attemptId, UserID: studentId },
      include: {
        Exercises: {
          select: { Title: true, Type: true, MaxScore: true }
        },
        Submissions: {
          orderBy: { SubmissionID: 'asc' },
          include: {
            Answers: {
              select: { AnswerID: true, Content: true }
            },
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
      return res.status(404).json({ success: false, message: 'Không tìm thấy kết quả bài kiểm tra' });
    }
    if (
      attempt.Exercises.Type === 'Quiz' &&
      ['Pending', 'PendingReview', 'Draft'].includes(attempt.GradingStatus) &&
      attempt.Submissions.some((submission) => submission.TestQuestions.QuestionType === 'essay')
    ) {
      return res.status(409).json({ success: false, message: 'Kết quả đang chờ giảng viên chấm và công bố' });
    }

    if (attempt.Exercises.Type !== 'Quiz') {
      return res.status(200).json({
        success: true,
        data: {
          attemptId: attempt.AttemptID,
          type: 'Practice',
          title: attempt.Exercises.Title,
          totalScore: Number(attempt.TotalScore),
          maxScore: Number(attempt.Exercises.MaxScore) || 10,
          instructorFeedback: attempt.InstructorFeedback || '',
          submissions: attempt.Submissions.map((submission) => {
            let code = submission.CodeSubmitted;
            let savedTestCases = [];
            let questionResults = [];

            if (typeof code === 'string') {
              try {
                const parsed = JSON.parse(code);
                if (parsed && typeof parsed === 'object' && typeof parsed.answer === 'string') {
                  code = parsed.answer;
                  savedTestCases = Array.isArray(parsed.testCases) ? parsed.testCases : [];
                  questionResults = Array.isArray(parsed.questions) ? parsed.questions : [];
                }
              } catch (error) {
                if (!(error instanceof SyntaxError)) throw error;
              }
            }

            return {
              question: submission.TestQuestions.Content,
              codeSubmitted: code,
              isCorrect: submission.IsCorrect,
              scoreEarned: Number(submission.ScoreEarned),
              points: Number(submission.TestQuestions.Points),
              questionResults,
              testCases: savedTestCases.map((testCase) => {
                const hidden = testCase?.hidden === true;
                return {
                  input: hidden || typeof testCase?.input !== 'string' ? '' : testCase.input,
                  expected: hidden || typeof testCase?.expected !== 'string' ? '' : testCase.expected,
                  status: typeof testCase?.status === 'string' ? testCase.status : '',
                  actual: hidden || typeof testCase?.actual !== 'string' ? '' : testCase.actual,
                  passed: testCase?.passed === true,
                  hidden
                };
              })
            };
          })
        }
      });
    }

    const questions = attempt.Submissions.map((submission) => {
      let savedAnswer = submission.CodeSubmitted;
      let snapshot = null;

      if (typeof savedAnswer === 'string') {
        try {
          const parsed = JSON.parse(savedAnswer);
          if (parsed && typeof parsed === 'object') {
            snapshot = parsed;
            savedAnswer = parsed.answer ?? null;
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
        selectedAnswer: savedAnswer ?? submission.Answers?.Content ?? null,
        codeSubmitted: snapshot?.type === 'code' && typeof snapshot?.answer === 'string' ? snapshot.answer : null,
        testCases: snapshot?.type === 'code' && Array.isArray(snapshot?.testCases)
          ? snapshot.testCases.map((testCase) => {
              const hidden = testCase?.hidden === true;
              return {
                input: hidden || typeof testCase?.input !== 'string' ? '' : testCase.input,
                expectedOutput: hidden || typeof testCase?.expected !== 'string' ? '' : testCase.expected,
                actualOutput: hidden || typeof testCase?.actual !== 'string' ? '' : testCase.actual,
                status: typeof testCase?.status === 'string' ? testCase.status : '',
                passed: testCase?.passed === true,
                hidden
              };
            })
          : [],
        correctAnswers: submission.TestQuestions.Answers
          .filter((answer) => answer.IsCorrect)
          .map((answer) => answer.Content),
        options: submission.TestQuestions.Answers.map((answer) => ({
          content: answer.Content,
          isCorrect: answer.IsCorrect,
          isSelected: answer.AnswerID === submission.Answers?.AnswerID ||
            (!submission.Answers && typeof savedAnswer === 'string' && answer.Content === savedAnswer)
        })),
        explanation: submission.TestQuestions.Explanation
      };
    });

    res.status(200).json({
      success: true,
      data: {
        attemptId: attempt.AttemptID,
        type: 'Quiz',
        title: attempt.Exercises.Title,
        totalScore: Number(attempt.TotalScore),
        instructorFeedback: attempt.InstructorFeedback || '',
        questions
      }
    });
  } catch (error) {
    console.error('Lỗi lấy chi tiết kết quả bài kiểm tra:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

module.exports = {
  getStudentQuizzes,
  getStudentQuiz,
  submitStudentQuiz,
  getStudentResults,
  getStudentQuizResultDetail
};
