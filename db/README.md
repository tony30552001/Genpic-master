# Database Schema

This folder contains PostgreSQL migration scripts for Phase 2.

## Connection

Set `DATABASE_URL` in your Functions settings (local or Azure). Example:

```text
postgresql://<user>:<password>@<host>:5432/<db>?sslmode=require
```

## Apply

push 到 `main` 時 CI 會在部署 API 前自動套用（見 `docs/DEPLOYMENT_GUIDE_AZURE.md` 第 5 節）。
`api/scripts/migrate.cjs` 讀取 `DATABASE_URL`（`DATABASE_SSL=true` 時啟用 SSL），以 `schema_migrations` 記錄已套用的檔案，只執行尚未記錄的 migration。

```powershell
# 套用所有尚未執行的 migration
npm --prefix api run migrate

# 既有資料庫第一次使用時，標記到最後一支已套用的檔案
node api/scripts/migrate.cjs --baseline 047_audio_uploads.sql
```

- 新增 schema 變更時使用下一個編號的新檔案；已套用的檔案不要再修改。
- migration 會在新版 API 上線前執行，必須與目前線上的 API 相容；移除欄位要等不再讀取它的程式部署後再加入。

Notes:
- The schema uses `pgvector` and expects the `vector` extension.
- Tenant isolation is modeled via `tenant_id` on all tables.
