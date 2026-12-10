export const backendRepository = {
  async checkHealth(input: string): Promise<string> {
    const baseUrl = input.trim().replace(/\/+$/, '');
    let url: URL;
    try {
      url = new URL(baseUrl);
    } catch {
      throw new Error('Nhập URL backend hợp lệ, ví dụ https://your-service.run.app.');
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      throw new Error('URL backend phải bắt đầu bằng https:// hoặc http://.');
    }
    if (url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
      throw new Error('Chỉ nhập URL gốc của backend, không thêm /docs hoặc /health.');
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
      const response = await fetch(`${url.origin}/health`, { signal: controller.signal });
      if (!response.ok) throw new Error(`Backend trả lỗi HTTP ${response.status}.`);
      const data: unknown = await response.json();
      if (
        typeof data !== 'object' ||
        data === null ||
        !('status' in data) ||
        data.status !== 'ok'
      ) {
        throw new Error('Backend phản hồi nhưng dữ liệu không đúng dạng {"status":"ok"}.');
      }
      return `Kết nối thành công! GET /health → HTTP ${response.status}\n${JSON.stringify(data)}`;
    } catch (error) {
      if (controller.signal.aborted) {
        throw new Error('Backend chưa phản hồi sau 30 giây. Hãy thử lại.');
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  },
};
