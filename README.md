Once the contents of this folder change, update this document.

# PDF 转 MOBI 在线转换器

纯 JavaScript 实现的 PDF 转 MOBI 格式在线转换工具，无需后端服务器。

## Architecture

基于 PDF.js 解析 PDF，自定义 MOBI 生成器创建 Kindle 兼容文件，所有处理在浏览器端完成。

## File Registry

| Name | Status | Core Function |
|------|--------|---------------|
| index.html | Active | 主页面入口，UI 结构 |
| styles.css | Active | 样式表，响应式设计 |
| app.js | Active | 应用逻辑，UI 交互处理 |
| converter.js | Active | PDF 解析和 MOBI 生成核心 |

## Usage

1. 直接在浏览器中打开 `index.html`
2. 拖拽或点击上传 PDF 文件
3. 可选填写书籍标题和作者
4. 点击"开始转换"
5. 转换完成后下载 MOBI 文件

## Technical Notes

- 使用 PDF.js (Mozilla) 解析 PDF
- 实现 PalmDOC 压缩算法
- 生成标准 MOBI 格式（Kindle 兼容）
- 支持文本、图片和基本排版保留
