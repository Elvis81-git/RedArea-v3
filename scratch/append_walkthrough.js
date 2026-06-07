const fs = require('fs');
const path = 'C:/Users/81/.gemini/antigravity/brain/79bbd97c-d02a-4255-a141-24c2a1d9273f/walkthrough.md';

const textToAppend = `

### 32. 玩家 4 方向身體與 2 方向獨立旋轉步槍渲染升級 (最新實作)

我們為玩家角色引入了精細的 4 方向身體姿勢（Body Sprite）與 2 方向獨立旋轉武器（Rifle Sprite）的複合式渲染架構，替代原先全身單一圖片的簡單轉向：

1. **4 方向身體姿勢判定 (4-Directional Player Body)**：
   - 玩家身體不再隨著滑鼠視線角度精確旋轉，而是始終保持垂直直立繪製，以提升俯視畫面的方向感與真實感。
   - 根據滑鼠（或瞄準方向）相對於玩家坐標點的象限，動態切換渲染 4 張獨立的身體圖片：
     - **滑鼠在右上方** (\`cos(angle) >= 0 && sin(angle) <= 0\`)：繪製 \`player-right-up.png\`。
     - **滑鼠在右下方** (\`cos(angle) >= 0 && sin(angle) > 0\`)：繪製 \`player-right-down.png\`。
     - **滑鼠在左上方** (\`cos(angle) < 0 && sin(angle) <= 0\`)：繪製 \`player-left-up.png\`。
     - **滑鼠在左下方** (\`cos(angle) < 0 && sin(angle) > 0\`)：繪製 \`player-left-down.png\`。

2. **2 方向獨立步槍指向旋轉 (2-Directional Independent Rifle Rotation)**：
   - 步槍以玩家角色中心點為原點進行精準指向旋轉。
   - 將瞄準角度轉換為以「角色正上方為 0 度」的 360 度制：
     - **右半球 (0 ~ 180 度，從上方順時針到下方)**：使用 \`rifle-right.png\` 步槍圖片，並直接將畫布旋轉 \`angle\` 弧度，使槍口完美跟隨滑鼠。
     - **左半球 (180 ~ 360 度，從下方順時針到上方)**：使用 \`rifle-left.png\` 步槍圖片，由於此圖片默認朝左，我們將其旋轉 \`angle - Math.PI\` 弧度，保證步槍槍口在左側瞄準時精確對準滑鼠方向。
   - 步槍在層級上被繪製在身體圖片上方，形成士兵雙手端槍瞄準的精緻視覺效果。

3. **機器人與 BOSS 維持原有機制**：
   - 遵照需求，普通 AI 機器人與 BOSS 維持原本的單一 2D 素材跟隨 \`angle\` 全身旋轉繪製，不做更動。
`;

fs.appendFileSync(path, textToAppend, 'utf8');
console.log('Appended successfully!');
