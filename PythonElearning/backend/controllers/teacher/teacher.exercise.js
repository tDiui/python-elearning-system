const { prisma, Prisma } = require('./teacher.shared');

const createExercise = async (req, res) => {
  try {
    const { lessonId, title, difficulty, subtype } = req.body;
    
    // Kiểm tra bắt buộc phải có LessonID
    if (!lessonId) {
      return res.status(400).json({ success: false, message: 'Vui lòng chọn Chủ đề (Bài học)' });
    }

    const parsedLessonId = Number(lessonId);
    if (!Number.isSafeInteger(parsedLessonId) || parsedLessonId <= 0) {
      return res.status(400).json({ success: false, message: 'ID bài học không hợp lệ.' });
    }

    const lesson = await prisma.lessons.findFirst({
      where: {
        LessonID: parsedLessonId,
        Chapters: { Courses: { InstructorID: req.user.userId } }
      },
      select: {
        Title: true,
        Chapters: { select: { CourseID: true, Title: true } }
      }
    });

    if (!lesson) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy bài học' });
    }

    const topicName = lesson.Chapters.Title.slice(0, 150);
    let topic = await prisma.knowledgeTopics.findFirst({
      where: {
        CourseID: lesson.Chapters.CourseID,
        TopicName: topicName
      }
    });

    if (!topic) {
      topic = await prisma.knowledgeTopics.create({
        data: {
          CourseID: lesson.Chapters.CourseID,
          TopicName: topicName,
          Description: lesson.Title
        }
      });
    }

    // Chuyển đổi chữ Easy/Medium/Hard thành số 1/2/3 cho SQL
    const diffLevel = difficulty === 'Hard' ? 3 : difficulty === 'Medium' ? 2 : 1;
    const exerciseSubtype = ['code', 'multipleChoice', 'theory'].includes(subtype) ? subtype : 'code';

    const newEx = await prisma.exercises.create({
      data: {
        LessonID: parsedLessonId,
        TopicID: topic.TopicID,
        Title: title, 
        Type: 'Practice',
        TimeLimitMinutes: 15, 
        DifficultyLevel: diffLevel, 
        MaxScore: 10,
        Status: 'Draft',
        QuizConfig: JSON.stringify({ subtype: exerciseSubtype, questions: [] })
      }
    });
    res.status(201).json({ success: true, data: newEx });
  } catch (error) {
    console.error('Lỗi tạo bài tập:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const deleteExercise = async (req, res) => {
  try {
    const exerciseId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(exerciseId) || exerciseId <= 0) {
      return res.status(400).json({ success: false, message: 'ID bài tập không hợp lệ.' });
    }
    const exercise = await prisma.exercises.findFirst({
      where: {
        ExerciseID: exerciseId,
        Lessons: { Chapters: { Courses: { InstructorID: req.user.userId } } }
      },
      select: { ExerciseID: true }
    });
    if (!exercise) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy bài tập thuộc khóa học của bạn.' });
    }
    await prisma.exercises.delete({ where: { ExerciseID: exerciseId } });
    res.status(200).json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

// GET: LẤY DANH SÁCH TẤT CẢ BÀI TẬP CỦA GIẢNG VIÊN
// GET: LẤY DANH SÁCH BÀI TẬP (Chỉ lấy Type = 'Practice')
const getTeacherExercises = async (req, res) => {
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
    const exercises = await prisma.exercises.findMany({
      where: {
        Type: 'Practice',
        Lessons: { Chapters: { Courses: { InstructorID: teacherId }, ...courseFilter } }
      },
      include: { Lessons: { include: { Chapters: true } } }
    });

    const parseJsonArray = (value) => {
      if (!value) return [];
      try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed : [String(value).trim()].filter(Boolean);
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
        return String(value).split('\n').map((s) => s.trim()).filter(Boolean);
      }
    };

    const formattedExercises = exercises.map(ex => {
      let practiceConfig = {};
      if (ex.QuizConfig) {
        try {
          practiceConfig = JSON.parse(ex.QuizConfig) || {};
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error;
        }
      }
      const subtype = ['code', 'multipleChoice', 'theory'].includes(practiceConfig.subtype)
        ? practiceConfig.subtype
        : 'code';
      return {
        id: ex.ExerciseID,
        title: ex.Title,
        chapter: ex.Lessons?.Chapters?.Title || 'N/A',
        difficulty: ex.DifficultyLevel === 1 ? 'Easy' : ex.DifficultyLevel === 2 ? 'Medium' : 'Hard',
        timeLimit: ex.TimeLimitMinutes,
        status: ex.Status,
        subtype,
        questions: Array.isArray(practiceConfig.questions) ? practiceConfig.questions : [],
        content: ex.Content || '',
        starterCode: ex.StarterCode || '',
        hints: parseJsonArray(ex.Hints),
        testCases: parseJsonArray(ex.TestCases)
      };
    });

    res.status(200).json({ success: true, data: formattedExercises });
  } catch (error) {
    console.error('Lỗi lấy danh sách Bài tập:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const normalizeQuestionBankInput = (input) => {
  const allowedTypes = ['multipleChoice', 'trueFalse', 'fillIn', 'essay'];
  if (!input || typeof input !== 'object' || !allowedTypes.includes(input.type)) {
    return { error: 'Loại câu hỏi không hợp lệ.' };
  }
  if (typeof input.text !== 'string' || !input.text.trim()) {
    return { error: 'Nội dung câu hỏi không được để trống.' };
  }
  const points = Number(input.points);
  if (!Number.isFinite(points) || points <= 0 || points > 100) {
    return { error: 'Điểm câu hỏi phải lớn hơn 0 và không vượt quá 100.' };
  }

  const options = [];
  let correctAnswer;
  if (input.type === 'multipleChoice') {
    if (!Array.isArray(input.options) || input.options.length < 2) {
      return { error: 'Câu trắc nghiệm cần ít nhất hai lựa chọn.' };
    }
    for (const [index, option] of input.options.entries()) {
      if (!option || typeof option.text !== 'string' || !option.text.trim()) {
        return { error: 'Nội dung lựa chọn không được để trống.' };
      }
      options.push({
        id: String(option.id || index + 1),
        text: option.text.trim(),
        isCorrect: option.isCorrect === true
      });
    }
    if (options.filter((option) => option.isCorrect).length !== 1) {
      return { error: 'Câu trắc nghiệm phải có đúng một đáp án đúng.' };
    }
  } else if (input.type === 'trueFalse') {
    if (typeof input.correctAnswer !== 'boolean') {
      return { error: 'Câu đúng/sai cần chọn đáp án đúng.' };
    }
    correctAnswer = input.correctAnswer;
  } else if (input.type === 'fillIn') {
    if (typeof input.correctAnswer !== 'string' || !input.correctAnswer.trim()) {
      return { error: 'Vui lòng nhập đáp án đúng cho câu điền vào.' };
    }
    correctAnswer = input.correctAnswer.trim();
  }

  return {
    value: {
      QuestionType: input.type,
      Content: input.text.trim(),
      Points: points,
      Explanation: typeof input.explanation === 'string' && input.explanation.trim()
        ? input.explanation.trim()
        : null,
      OptionsJSON: JSON.stringify({ options, correctAnswer })
    }
  };
};

const formatQuestionBankQuestion = (question) => {
  let answerData;
  try {
    answerData = JSON.parse(question.OptionsJSON);
  } catch (error) {
    console.error(`Ngân hàng câu hỏi ${question.QuestionBankQuestionID} có OptionsJSON không hợp lệ:`, error);
    throw new Error('Dữ liệu đáp án trong ngân hàng câu hỏi không hợp lệ.');
  }
  return {
    id: String(question.QuestionBankQuestionID),
    type: question.QuestionType,
    text: question.Content,
    points: Number(question.Points),
    explanation: question.Explanation || '',
    ...(question.QuestionType === 'multipleChoice'
      ? {
          options: (Array.isArray(answerData.options) ? answerData.options : []).map((opt, idx) =>
            typeof opt === 'string'
              ? { id: String(idx + 1), text: opt, isCorrect: answerData.correctAnswer === idx }
              : opt
          )
        }
      : {}),
    ...(['trueFalse', 'fillIn'].includes(question.QuestionType)
      ? { correctAnswer: answerData.correctAnswer }
      : {})
  };
};

const getQuestionBank = async (req, res) => {
  try {
    const courseId = Number(req.query.courseId);
    if (!Number.isSafeInteger(courseId) || courseId <= 0) {
      return res.status(400).json({ success: false, message: 'ID khóa học không hợp lệ.' });
    }
    const course = await prisma.courses.findFirst({
      where: { CourseID: courseId, InstructorID: req.user.userId },
      select: { CourseID: true }
    });
    if (!course) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy khóa học thuộc quyền quản lý của bạn.' });
    }
    const questions = await prisma.questionBankQuestions.findMany({
      where: { CourseID: courseId },
      orderBy: [{ CreatedAt: 'desc' }, { QuestionBankQuestionID: 'desc' }]
    });
    return res.status(200).json({
      success: true,
      data: questions.map(formatQuestionBankQuestion)
    });
  } catch (error) {
    console.error('Lỗi lấy ngân hàng câu hỏi:', error);
    return res.status(500).json({ success: false, message: error.message || 'Không thể tải ngân hàng câu hỏi.' });
  }
};

const createQuestionBankQuestion = async (req, res) => {
  try {
    const courseId = Number(req.body?.courseId);
    if (!Number.isSafeInteger(courseId) || courseId <= 0) {
      return res.status(400).json({ success: false, message: 'ID khóa học không hợp lệ.' });
    }
    const normalized = normalizeQuestionBankInput(req.body?.question);
    if (normalized.error) {
      return res.status(400).json({ success: false, message: normalized.error });
    }
    const course = await prisma.courses.findFirst({
      where: { CourseID: courseId, InstructorID: req.user.userId },
      select: { CourseID: true }
    });
    if (!course) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy khóa học thuộc quyền quản lý của bạn.' });
    }
    const question = await prisma.questionBankQuestions.create({
      data: { CourseID: courseId, ...normalized.value }
    });
    return res.status(201).json({ success: true, data: formatQuestionBankQuestion(question) });
  } catch (error) {
    console.error('Lỗi tạo câu hỏi ngân hàng:', error);
    return res.status(500).json({ success: false, message: 'Không thể tạo câu hỏi.' });
  }
};

const updateQuestionBankQuestion = async (req, res) => {
  try {
    const questionId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(questionId) || questionId <= 0) {
      return res.status(400).json({ success: false, message: 'ID câu hỏi không hợp lệ.' });
    }
    const normalized = normalizeQuestionBankInput(req.body?.question);
    if (normalized.error) {
      return res.status(400).json({ success: false, message: normalized.error });
    }
    const ownedQuestion = await prisma.questionBankQuestions.findFirst({
      where: {
        QuestionBankQuestionID: questionId,
        Courses: { InstructorID: req.user.userId }
      },
      select: { QuestionBankQuestionID: true }
    });
    if (!ownedQuestion) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy câu hỏi thuộc khóa học của bạn.' });
    }
    const question = await prisma.questionBankQuestions.update({
      where: { QuestionBankQuestionID: questionId },
      data: { ...normalized.value, UpdatedAt: new Date() }
    });
    return res.status(200).json({ success: true, data: formatQuestionBankQuestion(question) });
  } catch (error) {
    console.error('Lỗi cập nhật câu hỏi ngân hàng:', error);
    return res.status(500).json({ success: false, message: error.message || 'Không thể cập nhật câu hỏi.' });
  }
};

const deleteQuestionBankQuestion = async (req, res) => {
  try {
    const questionId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(questionId) || questionId <= 0) {
      return res.status(400).json({ success: false, message: 'ID câu hỏi không hợp lệ.' });
    }
    const ownedQuestion = await prisma.questionBankQuestions.findFirst({
      where: {
        QuestionBankQuestionID: questionId,
        Courses: { InstructorID: req.user.userId }
      },
      select: { QuestionBankQuestionID: true }
    });
    if (!ownedQuestion) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy câu hỏi thuộc khóa học của bạn.' });
    }
    await prisma.questionBankQuestions.delete({
      where: { QuestionBankQuestionID: questionId }
    });
    return res.status(200).json({ success: true, message: 'Đã xóa câu hỏi khỏi ngân hàng.' });
  } catch (error) {
    console.error('Lỗi xóa câu hỏi ngân hàng:', error);
    return res.status(500).json({ success: false, message: 'Không thể xóa câu hỏi.' });
  }
};


const updateExerciseDetails = async (req, res) => {
  try {
    const exerciseId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(exerciseId) || exerciseId <= 0) {
      return res.status(400).json({ success: false, message: 'ID bài tập không hợp lệ.' });
    }
    const exercise = await prisma.exercises.findFirst({
      where: {
        ExerciseID: exerciseId,
        Lessons: { Chapters: { Courses: { InstructorID: req.user.userId } } }
      },
      select: { ExerciseID: true, Type: true, QuizConfig: true }
    });
    if (!exercise) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy bài tập thuộc khóa học của bạn.' });
    }
    
    // 1. THÊM QuizConfig VÀO ĐÂY ĐỂ LẤY DỮ LIỆU TỪ FRONTEND GỬI LÊN
    const { title, difficulty, timeLimit, content, starterCode, hints, testCases, status, QuizConfig, subtype, questions } = req.body;

    const dataToUpdate = {};
    if (title !== undefined) dataToUpdate.Title = title;
    if (difficulty !== undefined) dataToUpdate.DifficultyLevel = difficulty === 'Easy' ? 1 : difficulty === 'Medium' ? 2 : 3;
    if (timeLimit !== undefined) dataToUpdate.TimeLimitMinutes = parseInt(timeLimit);
    if (content !== undefined) dataToUpdate.Content = content;
    if (starterCode !== undefined) dataToUpdate.StarterCode = starterCode;
    if (status !== undefined) {
      if (!['Draft', 'Published'].includes(status)) {
        return res.status(400).json({ success: false, message: 'Trạng thái bài tập không hợp lệ.' });
      }
      dataToUpdate.Status = status;
    }
    if (hints !== undefined) dataToUpdate.Hints = JSON.stringify(hints);
    if (testCases !== undefined) dataToUpdate.TestCases = JSON.stringify(testCases);
    
    // 2. THÊM DÒNG NÀY ĐỂ ĐẨY QUIZCONFIG VÀO OBJECT CẬP NHẬT
    if (QuizConfig !== undefined) {
      let parsedConfig;
      try {
        parsedConfig = typeof QuizConfig === 'string' ? JSON.parse(QuizConfig) : QuizConfig;
      } catch (error) {
        return res.status(400).json({ success: false, message: 'QuizConfig không hợp lệ.' });
      }
      if (parsedConfig && typeof parsedConfig === 'object') {
        if (parsedConfig.openAt && parsedConfig.closeAt && new Date(parsedConfig.closeAt) <= new Date(parsedConfig.openAt)) {
          return res.status(400).json({ success: false, message: 'Thời gian đóng phải sau thời gian mở.' });
        }
        parsedConfig.gradingMode = parsedConfig.gradingMode === 'manual' ? 'manual' : 'auto';
        parsedConfig.openAt = parsedConfig.openAt || null;
        parsedConfig.closeAt = parsedConfig.closeAt || null;
      }
      dataToUpdate.QuizConfig = JSON.stringify(parsedConfig);
    } else if (subtype !== undefined || questions !== undefined) {
      let practiceConfig = {};
      if (exercise.QuizConfig) {
        try {
          practiceConfig = JSON.parse(exercise.QuizConfig) || {};
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error;
        }
      }
      if (subtype !== undefined && ['code', 'multipleChoice', 'theory'].includes(subtype)) {
        practiceConfig.subtype = subtype;
      }
      if (questions !== undefined) {
        practiceConfig.questions = Array.isArray(questions) ? questions : [];
      }
      dataToUpdate.QuizConfig = JSON.stringify(practiceConfig);
    }

    await prisma.exercises.update({
      where: { ExerciseID: exerciseId },
      data: dataToUpdate
    });

    res.status(200).json({ success: true });
  } catch (error) {
    console.error('Lỗi cập nhật Bài tập/Quiz:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

// GET: LẤY DANH SÁCH BÀI KIỂM TRA (Type = 'Quiz')

module.exports = { createExercise, deleteExercise, getTeacherExercises, getQuestionBank, createQuestionBankQuestion, updateQuestionBankQuestion, deleteQuestionBankQuestion, updateExerciseDetails };
