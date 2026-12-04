const { GoogleGenAI } = require('@google/genai');

// Hàm bóc tách JSON an toàn bằng Regex (Chống lỗi model nói lan man ngoài khối JSON)
const extractSafeJSON = (rawText) => {
  if (!rawText) throw new Error('Phản hồi từ AI trống');
  
  // Tìm vị trí của dấu { đầu tiên và dấu } cuối cùng
  const firstBrace = rawText.indexOf('{');
  const lastBrace = rawText.lastIndexOf('}');
  
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('Không tìm thấy cấu trúc JSON hợp lệ trong phản hồi');
  }
  
  const jsonString = rawText.substring(firstBrace, lastBrace + 1);
  return JSON.parse(jsonString);
};

const DEFAULT_AI_TIMEOUT_MS = 30000;

const withTimeout = async (promiseFactory, timeoutMs, timeoutMessage) => {
  let timeoutId;
  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
  });
  try {
    return await Promise.race([promiseFactory(), timeoutPromise]);
  } finally {
    clearTimeout(timeoutId);
  }
};

const callLLMProvider = async (promptText, options = {}) => {
  const provider = options.provider || process.env.AI_PROVIDER || 'gemini'; // 'gemini' | 'openai'
  const startTime = Date.now();
  const timeoutMs = Number.isFinite(Number(options.timeoutMs)) && Number(options.timeoutMs) > 0
    ? Number(options.timeoutMs)
    : DEFAULT_AI_TIMEOUT_MS;

  try {
    if (provider === 'gemini') {
      const modelName = options.modelName || process.env.GEMINI_MODEL || 'gemini-2.5-flash';
      const apiKey = options.apiKey || process.env.GEMINI_API_KEY;
      if (!apiKey) throw new Error('Chưa cấu hình API Key cho Gemini.');
      const ai = new GoogleGenAI({ apiKey });

      const response = await withTimeout(
        () => ai.models.generateContent({
          model: modelName,
          contents: promptText,
          config: {
            temperature: 0.2,
            responseMimeType: 'application/json',
            httpOptions: { retryOptions: { attempts: 1 } }
          }
        }),
        timeoutMs,
        'Không thể kết nối dịch vụ AI, vui lòng thử lại sau.'
      );

      const rawText = response.text;
      const parsedData = extractSafeJSON(rawText);

      return {
        success: true,
        provider: 'Google Gemini',
        modelName: modelName,
        rawResponse: rawText,
        parsedData: parsedData,
        promptTokens: response.usageMetadata?.promptTokenCount || null,
        completionTokens: response.usageMetadata?.candidatesTokenCount || null,
        processingTimeMs: Date.now() - startTime
      };
    }

    if (provider === 'openai') {
      const baseUrl = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1/chat/completions')
        .replace(/\/+$/, '');
      const apiUrl = baseUrl.endsWith('/chat/completions')
        ? baseUrl
        : `${baseUrl}/chat/completions`;
      const modelName = options.modelName || process.env.OPENAI_MODEL || 'gpt-4o-mini';
      const apiKey = options.apiKey || process.env.OPENAI_API_KEY;
      if (!apiKey) throw new Error('Chưa cấu hình API Key cho OpenAI.');

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      let response;
      try {
        response = await fetch(apiUrl, {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            model: modelName,
            messages: [
              { role: 'system', content: 'Bạn là hệ thống gợi ý lộ trình học tập. Chỉ trả về duy nhất định dạng JSON hợp lệ.' },
              { role: 'user', content: promptText }
            ],
            temperature: 0.2,
            response_format: { type: 'json_object' }
          })
        });
      } catch (fetchError) {
        if (fetchError?.name === 'AbortError') {
          throw new Error('Không thể kết nối dịch vụ AI, vui lòng thử lại sau.');
        }
        throw fetchError;
      } finally {
        clearTimeout(timeoutId);
      }

      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error?.message || 'Không thể kết nối dịch vụ AI, vui lòng thử lại sau.');
      }

      const rawText = result.choices?.[0]?.message?.content || '';
      const parsedData = extractSafeJSON(rawText);

      return {
        success: true,
        provider: 'OpenAI Compatible',
        modelName: modelName,
        rawResponse: rawText,
        parsedData: parsedData,
        promptTokens: result.usage?.prompt_tokens || null,
        completionTokens: result.usage?.completion_tokens || null,
        processingTimeMs: Date.now() - startTime
      };
    }

    throw new Error(`Provider '${provider}' chưa được hỗ trợ.`);

  } catch (error) {
    const rawMessage = String(error?.message || '');
    const normalized = rawMessage.toLowerCase();
    const friendlyMessage = normalized.includes('permission_denied') || normalized.includes('free tier') || normalized.includes('billing')
      ? 'Dịch vụ AI từ chối yêu cầu (403). Kiểm tra API key/quyền truy cập hoặc bật billing cho Gemini, hoặc chuyển provider khác trong Cài đặt hệ thống.'
      : (rawMessage || 'Không thể kết nối dịch vụ AI, vui lòng thử lại sau.');
    return {
      success: false,
      provider: provider,
      modelName: options.modelName || 'unknown',
      rawResponse: null,
      parsedData: null,
      errorMessage: friendlyMessage,
      processingTimeMs: Date.now() - startTime
    };
  }
};

module.exports = { callLLMProvider, extractSafeJSON };