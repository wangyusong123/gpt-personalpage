# OK Computer 修复补充说明

本次交付聚焦于交互补齐、界面优化及附件上传策略的实现。以下内容可帮助在部署前完成配置与自检。

## 1. 前端事件补齐
- `fix-event.js` 暴露 `initInteractions` 以及细分的事件绑定函数。
- 引入方式：
  ```js
  import { initInteractions } from './fix-event.js';

  initInteractions({
    root: document,
    onEducationAdd: () => router.push('/profile/education/new'),
    uploaderFactory: () => createUploader({ refreshToken }),
    cartStore,
    cartBadge: document.querySelector('.okc-cart-badge')
  });
  ```

## 2. 超级小爱主题
- `theme-xiaoai.css` 覆盖明亮主题、按钮、表格、瀑布流等关键样式。
- 将该文件引入到入口 HTML 或框架的全局样式中即可：
  ```html
  <link rel="stylesheet" href="/theme-xiaoai.css" />
  ```

## 3. 业绩子类卡片瀑布流
- `card-waterfall.js` 导出 `AchievementGallery` 组件，可在任意 DOM 容器中初始化：
  ```js
  import { AchievementGallery } from './card-waterfall.js';

  const gallery = new AchievementGallery(document.querySelector('#achievement-root'), {
    items: awardList,
    onSelect: (ids) => console.log('selected rows', ids)
  });
  ```
- 组件默认提供「卡片瀑布流」与「列表」视图切换，列表支持全选。

## 4. 阿里云盘直链上传
- `upload-alioss.js` 封装了前端秒传、阿里云盘与 MinIO 双通道上传：
  ```js
  import { createUploader } from './upload-alioss.js';

  const uploader = createUploader({
    provider: 'aliyun',
    endpoint: '/api/upload/ali',
    refreshToken: process.env.VITE_ALI_REFRESH_TOKEN
  });

  const result = await uploader.upload(file, {
    category: '奖项',
    year: 2024,
    userHash: user.hash
  });
  ```
- **目录结构**：`/alist/业绩库/用户hash/类别_年份_文件名`
- **直链有效期**：默认 15 天，后端可在 `/complete` 接口中刷新。
- **环境切换**：将 `provider` 设置为 `minio` 即可使用本地桶上传。

### 4.1 接口约定
阿里云盘上传端点需实现以下接口：
- `POST /api/upload/ali/instant` → `{ hit: boolean, url?: string }`
- `POST /api/upload/ali/multipart` → `{ uploadId, fileId, partSize, partInfoList: [{ partNumber, uploadUrl }] }`
- `POST /api/upload/ali/complete` → `{ url }`

MinIO 预签端点需返回：
- `POST /api/upload/minio/presign` → `{ url, fields, directUrl? }`

## 5. 自检脚本
交付前执行以下命令确认前端与后端健康状态：
```bash
npm run lint
npm run build --mode staging
curl -X POST http://localhost:5244/api/health \
  -H "Content-Type: application/json" \
  -d '{"module":"basic,award,article,upload"}'
```

## 6. 常见问题
- **白屏 PDF 预览**：请确保调用 `renderPdfPreview` 并等待 Promise 完成。
- **购物车数量不刷新**：`bindCartBadge` 需要传入 Pinia store 并保证 `items` 数组中存在 `quantity` 字段。
- **附件按钮无响应**：`bindAttachmentUploads` 需传入 `uploaderFactory`，返回值需包含 `open()` 方法。

## 7. 支持
如需后端接口示例或对接文档，可联系交付团队获取 Postman 集合及演示环境。
