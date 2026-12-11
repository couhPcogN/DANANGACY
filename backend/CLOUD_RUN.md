# Deploy thử backend lên Cloud Run

Cấu hình này dùng để thử build, deploy và truy cập FastAPI qua HTTPS.
Chưa cần database: `/health`, `/docs` và `/openapi.json` vẫn hoạt động.
`/health/db` và API lịch trình sẽ trả lỗi 503 nếu chưa kết nối PostgreSQL.
Không chạy migration tự động lúc khởi động.

## 1. Chuẩn bị một lần

Cài [Google Cloud CLI](https://cloud.google.com/sdk/docs/install), mở lại PowerShell.
Tạo hoặc chọn Google Cloud project đã bật billing. Thay `YOUR_PROJECT_ID`
bằng **project ID**, không phải tên hiển thị:

```powershell
gcloud auth login
gcloud config set project YOUR_PROJECT_ID
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
```

Tài khoản deploy cần quyền tạo Cloud Run service, chạy build và sử dụng service
account. Với project do tổ chức quản lý, xem quyền trong
[hướng dẫn deploy từ source](https://docs.cloud.google.com/run/docs/deploying-source-code).
Nếu build báo thiếu `roles/run.builder`, cấp role cho service account build
được ghi trong thông báo lỗi rồi chạy lại.

## 2. Deploy từ thư mục backend

```powershell
cd D:\Danagacy\backend
gcloud run deploy danangacy-api-test --source . --region asia-southeast1 --allow-unauthenticated --port 8080 --memory 512Mi --cpu 1 --min-instances 0 --max-instances 1
```

Nếu CLI hỏi tạo Artifact Registry repository để lưu image, chọn `y`.
Google Cloud build image bằng Dockerfile đã thêm; không cần chạy Docker trên máy.
`.gcloudignore` loại `.env`, môi trường ảo và backup khỏi dữ liệu upload;
`.dockerignore` cũng loại chúng khỏi Docker build context.

Lệnh này mở URL công khai để thử bằng trình duyệt. Giới hạn tối đa một instance
phù hợp cho lần thử này; dịch vụ và quá trình build vẫn có thể phát sinh phí.

## 3. Kiểm tra

Lấy URL từ dòng `Service URL` sau khi deploy, ví dụ
`https://danangacy-api-test-....run.app`, rồi mở:

- `SERVICE_URL/health`: phải trả `{"status":"ok"}`.
- `SERVICE_URL/docs`: giao diện Swagger.
- `SERVICE_URL/openapi.json`: đặc tả API.

Hoặc dùng PowerShell:

```powershell
$serviceUrl = gcloud run services describe danangacy-api-test --region asia-southeast1 --format="value(status.url)"
Invoke-RestMethod "$serviceUrl/health"
Start-Process "$serviceUrl/docs"
```

API lịch trình chưa dùng được khi chưa có database; đây không phải lỗi deploy.
Muốn nối PostgreSQL cloud (khuyên dùng **Neon** hoặc **Supabase**):
1. Đặt biến `DATABASE_URL` (chuỗi `postgresql://...?sslmode=require` từ Neon/Supabase) trong môi trường local tạm hoặc Secret Manager, rồi chạy migration và seed dữ liệu mẫu:
   ```powershell
   $env:DATABASE_URL = "postgresql://USER:PASSWORD@HOST/DBNAME?sslmode=require"
   alembic upgrade head
   python -m app.db.seed
   ```
2. Deploy Cloud Run kèm biến môi trường production (bắt buộc có `JWT_SECRET_KEY`, `DATABASE_URL`, `ENVIRONMENT=production`, và `CORS_ORIGINS` cụ thể — dùng `CORS_ORIGINS=[]` nếu chỉ phát hành Mobile hoặc danh sách `https://...` cụ thể cho Web):
   ```powershell
   gcloud run deploy danangacy-api-test --source . --region asia-southeast1 --allow-unauthenticated --port 8080 --memory 512Mi --cpu 1 --min-instances 0 --max-instances 1 --set-env-vars "ENVIRONMENT=production,GEMINI_MODEL=gemini-2.5-flash,CORS_ORIGINS=[],GEOCODING_ENABLED=false" --set-secrets "DATABASE_URL=danangacy-db-url:latest,JWT_SECRET_KEY=danangacy-jwt-secret:latest,GEMINI_API_KEY=danangacy-gemini-key:latest"
   ```
   (Hoặc truyền tạm qua `--set-env-vars` khi demo thử nghiệm; không commit secret vào Git.)

   > **Lưu ý về Proxy Headers & Rate Limiting trên Cloud Run:** `Dockerfile` bật `--no-access-log --no-proxy-headers` và giữ `GEOCODING_TRUST_PROXY_HEADERS=false`, `GEOCODING_TRUSTED_PROXY_CIDRS=[]` (không dùng `--forwarded-allow-ips=*`). Khi chưa xác minh topology proxy nội bộ của Cloud Run, mọi request chưa đăng nhập (bao gồm `/api/places/search` và `/api/ai/*` của Guest) sẽ dùng chung bucket theo IP proxy nội bộ (chế độ fail-closed an toàn trong phạm vi demo). Ngoài ra cần cấu hình Cloud Logging exclusion cho `/api/places/search` trên `_Default` sink và các custom sink liên quan.

## 4. Deploy lại hoặc xóa sau khi thử

Sau khi sửa code, chạy lại lệnh deploy ở bước 2 để tạo revision mới.

```powershell
gcloud run services delete danangacy-api-test --region asia-southeast1
```

Xóa service không xóa image đã build. Có thể xóa các image không cần dùng trong
Artifact Registry trên Google Cloud Console để dọn phần lưu trữ còn lại.
