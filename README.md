# 霓虹零界 NEON ZERO — 官方网站

跨越现实的智能边界 · BEYOND THE BOUNDARIES OF INTELLIGENCE

## 运行

```bash
npm install
npm run dev                      # http://localhost:5177
npm run build                    # 输出到 dist/，可直接部署到任意静态托管
npm run preview -- --port 4177   # 本地预览构建产物 http://localhost:4177
```

## 站点结构

| 区块 | 锚点 | 内容 |
|---|---|---|
| 首页 | `#top` | 品牌主视觉、莫比乌斯环、ATOM8 CAD 规格条 |
| 01 愿景 | `#vision` | Vibe Making：降低硬件创造门槛；ATOM8 CAD 是起点（能生成 / 能修改 / 能制造）；从需求到交付的五个环节 |
| 02 演示 | `#demo` | 概念演示（3D 齿轮箱拆解动画）+ **真实产品**（嵌入 cad.92.run 的工作台窗口）+ 三步导览 + 原型状态 |
| 03 产品 | `#product` | 五张能力卡（横向滚动）、需求—建模—图纸—协同—生产、非共识判断、技术底座 |
| 04 路线 | `#roadmap` | 现在 / 下一步 / 远期，以及四项平台能力 |
| 05 场景 | `#field` | 四类典型场景与三类问题 |
| 06 关于 | `#about` | 品牌理念（零点 / 跨越 / 霓虹与光谱）、公司主体与产品信息 |
| 07 联系 | `#contact` | 联系表单（仅本地校验）与演示入口 |

## 目录

| 路径 | 作用 |
|---|---|
| `index.html` | 全部语义化内容与文案 |
| `src/main.js` | Lenis 平滑滚动、GSAP ScrollTrigger 编排、入场动画、导航、演示窗口（懒加载 / 重载 / 全屏）、表单校验 |
| `src/scene.js` | Three.js 主视觉：品牌莫比乌斯环、摄影棚环境光、尘埃粒子、Bloom 后期、各区块镜头与环体状态、齿轮箱拆解动画 |
| `src/gearbox.js` | 02 概念演示用的程序化行星齿轮箱 |
| `src/modeling-geometry.js` | 旧版「生成控制台」的零件几何（当前未调用，保留备查） |
| `src/styles/` | `base` 设计令牌与排版 · `chrome` 加载 / 导航 / 菜单 / 页脚 · `scenes` 各内容区 |
| `public/assets/neon-zero.glb` | 品牌环标模型（真实扭转环带，非 Torus） |
| `public/assets/demo-poster.jpg` | 演示窗口载入前的海报（cad.92.run 落地页截图） |
| `public/fonts/noto-sans-sc-700/900.woff2` | **展示级中文重体**，Noto Sans SC 的子集，只含标题级用字（当前 194 字，各约 29 KB）。子集之外的字自动落回 PingFang SC，所以改文案不会破版 |
| `scripts/update-display-font.mjs` | 重新生成上面的中文展示字子集 |
| `NEON-ZERO-Website-Plan.md` | 最初的建站规划（历史文档，结构已与当前站点不一致） |

### 02 演示窗口

- 演示地址写在 `index.html` 的 `<iframe id="demoFrame" data-src="https://cad.92.run">`，改 `data-src` 即可换演示环境。
- 窗口进入视口前 300px 才加载 iframe；载入完成后淡出海报。地址栏右侧提供「重新载入 / 全屏 / 新窗口打开」。
- 演示站需允许被嵌入（当前 cad.92.run 未设置 `X-Frame-Options` / `frame-ancestors`）。若之后对方禁止嵌入，窗口会停在海报画面，请改用「新窗口打开」。

### 重新生成中文展示字子集

标题文案增加或换字后重跑一次（会覆盖 `public/fonts/` 下两个文件，需要能访问 Google Fonts）：

```bash
node scripts/update-display-font.mjs
```

脚本会从 `index.html` 抽取标题、强调字、引用与导航里的非 ASCII 字符，请求按字定制的子集，并校验返回结果覆盖了全部展示字。字体用 `--font-display` 取用，`base.css` 里已经接好回退栈。

## 体验要点

- 首页：环体缓慢自转，鼠标移动带来轻微视角变化。
- 01 愿景：环体退到左后方做背景，右侧是「ATOM8 CAD 是这一愿景的起点」卡片。
- 02 演示：桌面端先固定播放拆解动画（原始形态 → 结构拆解 → 工程约束 → 物理现实），随后进入真实工作台；移动端不固定，滚动经过时驱动动画。
- 03 产品：桌面端纵向滚动驱动横向展开五张能力卡；移动端为原生横滑。正文滚到环体上方时环体自动压暗，保证文字可读。
- 无障碍：`prefers-reduced-motion` 下关闭滚动动效与环体自转（WebGL 画面保持静态）；无 WebGL 时降级为静态背景；支持键盘导航与跳转链接。

## 需要确认 / 替换的内容

- 联系区的正式邮箱仍是「待确认」占位，上线前请替换。
- 「原型 · 准备开放试用」等状态口径来自奇绩创坛申请表（2026-12），状态变化后请同步。
- 愿景部分用「Vibe Making」（对外愿景口径），产品能力处用「Vibe Modeling」（申请表与 BP 口径），如需统一请全局替换。
- 联系表单目前只做本地校验，不发送、不存储；如需收集线索，接入表单服务或自有 API。
