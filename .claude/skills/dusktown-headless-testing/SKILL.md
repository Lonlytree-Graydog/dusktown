---
name: dusktown-headless-testing
description: 在《晚风小城》项目中运行无头浏览器测试时使用。覆盖不操作物理鼠标、Playwright + Edge 启动参数、?play=1 进入游戏、小截图泵帧、避免容器音效与大量 resetItems 导致渲染器崩溃，以及清理残留 Edge 测试进程。
---

# 晚风小城 · 无头测试注意事项

本 Skill 记录在本项目中验证 UI / 玩法时必须遵守的测试方式和已踩过的坑，避免反复崩溃与超时。

## 硬性规则

- **不要操作物理鼠标，也不要点击或移动真实窗口。** 用户明确要求：“测试时不要操作鼠标，本机还有其他任务。”
- 只用无头浏览器（Playwright + Edge）、`page.evaluate`、合成键盘事件和 `page.screenshot` 验证功能。
- 不要调用 `__dusk.enter()` 或点击首页“开始”按钮：桌面端会请求指针锁定，用户明确反对锁定行为。改用 URL 参数 `?play=1` 直接进入对局。
- 不启动第二个 Vite 实例：先检查 `http://localhost:5173` 是否已有服务（通常已在运行）；有就复用，且不要停掉不是自己启动的服务。

## 启动与进入游戏

- Playwright 缓存路径：
  `C:/Users/Lenovo/AppData/Local/npm-cache/_npx/0b9ff77863cb6e9f/node_modules`
  运行时设置 `NODE_PATH` 指向该目录。
- 启动方式：
  ```js
  chromium.launch({
    channel: 'msedge',
    headless: true,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  })
  ```
- 推荐视口：`844 × 390`（横屏紧凑尺寸）。不要默认用 `1280 × 720`，软件渲染更容易崩。
- 进入对局：`http://localhost:5173/?seed=123456&play=1`。等待 `window.__DUSK_READY === true`。
- 常用调试入口 `window.__dusk`：`treasure`、`player`、`camera`、`collect()`、`setView()`、`equipped`、`tools`、`round` 等。必要时在 `src/main.js` 的 `window.__dusk` 中增加只读 getter 来观察状态。
- 瞄准数学：相机 forward = `(-sin(yaw)·cos(pitch), sin(pitch), -cos(yaw)·cos(pitch))`。
  从相机位置 `cam` 看向目标 `(tx, ty, tz)`：
  ```js
  yaw = Math.atan2(-(tx - cam.x), -(tz - cam.z));
  pitch = Math.atan2(ty - cam.y, Math.hypot(tx - cam.x, tz - cam.z));
  ```
  `player.setView({ x, z, yaw, pitch })` 会立即 `syncCamera()`，不需要等 `requestAnimationFrame`。

## 泵帧（推进游戏循环）

- 无头 Edge 几帧后就不再触发 `requestAnimationFrame`。不要 `await new Promise(r => requestAnimationFrame(r))`，会卡死。
- 用截图泵帧，每张 4×4 小图通常推进约 4 帧：
  ```js
  const pump = async (n = 2) => {
    for (let i = 0; i < n; i++) {
      await page.screenshot({ clip: { x: 0, y: 0, width: 4, height: 4 } });
    }
  };
  ```
- **每个步骤只泵 1–3 张**，不要一次泵 6–8 张或几十张；帧数越多越容易崩溃。
- 不要相信 `setTimeout` / 墙钟等待能推进游戏时间。

## 已遇到的崩溃坑与规避

### 1. 打开容器触发音效导致页面崩溃

- 调用 `treasure._openContainerInstantly(container, 0)` 会推入 `container-opened` 事件；下一帧 `handleTreasureEvents()` 调用 `audio.safeOpen(...)`，无头环境报 `AudioContext` 错误后渲染器直接崩溃（`Target crashed` / `Unable to capture screenshot`）。
- 测试容器内容时，不要走该事件路径，直接改状态并清空事件：
  ```js
  pkg.opened = true;
  pkg.openAnim = 1;
  for (const it of pkg.items) { it.locked = false; it.riseStart = null; }
  t.containerEvents = [];
  ```
- 之后用真实的 `__dusk.collect()` 验证拾取/装备流程即可。

### 2. 同一页面大量 `resetItems()` 导致崩溃

- 每局 `treasure.resetItems(seed)` 会重建实例化网格和几何体。连续十几次（尤其叠加全尺寸截图）会让无头软件渲染内存压力过大而崩溃。
- 统计刷新概率/分布时：拆到**独立浏览器或独立页面**，每页最多 8 局，且不要泵帧或截全图；例如 8 局 × 30 包 = 240 包已经足够验证 20% 概率。
- 不要把“概率统计”和“UI 交互测试”放在同一个页面里；超时后 `finally { await browser.close(); }` 必须执行。

### 3. 超时后残留 Edge 渲染进程

- 测试脚本超时被杀死后，会残留带 `playwright_chromiumdev_profile` 的 `msedge.exe` 渲染进程，拖累后续测试并造成随机崩溃。
- 重新测试前先清理**仅匹配测试 profile 的进程**，不要动用户正常打开的 Edge：
  ```powershell
  powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='msedge.exe'\" | Where-Object { \$_.CommandLine -match 'playwright_chromiumdev_profile' } | ForEach-Object { Stop-Process -Id \$_.ProcessId -Force -ErrorAction SilentlyContinue }"
  ```

### 4. 全尺寸截图放在长流程末尾

- 长流程末尾截全图容易失败。需要视觉证据时，另开一个**全新短脚本**：进游戏、摆好相机、泵 1–2 次、立即截图并关闭浏览器。
- 交互测试以 `page.evaluate` 返回值断言为主，截图只作补充。

## 推荐测试流程

1. 先 `node --check` 检查改动文件语法。
2. 把测试拆成小型独立脚本：主流程（拾取/交互/HUD）一个，概率统计一个，截图一个，帮助面板一个。
3. 每个脚本 `try / finally` 保证 `browser.close()`；超时时间控制在 80–115 秒内。
4. 收集 `page.on('pageerror')` 与 `console.error`，最终断言 `errors` 为空、关键状态值符合预期。
5. 只验证与改动相关的路径，避免每次全量回归。
