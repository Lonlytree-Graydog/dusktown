import {
  EQUIP_SLOTS, EQUIP_TYPES, ITEM_TYPES, SPAWN_RULES, TOOL_TYPES, WISH_RULES,
} from './collectibles.js';
import { TRADE_RULES, TRADER_ROLES } from './traders.js';
import { VENDING_RULES } from './vending.js';
import { DIFFICULTIES, DIFFICULTY_ORDER, formatCoefficient } from './difficulty.js';

const CURRENCY = '¤';

function formatPercent(part, whole) {
  if (!whole) return '—';
  const value = Math.round((part / whole) * 1000) / 10;
  return `${Number.isInteger(value) ? value.toFixed(0) : value.toFixed(1)}%`;
}

function formatValue(def) {
  return def.value == null ? '—' : `${def.value.toLocaleString('en-US')}${CURRENCY}`;
}

function formatCount(value) {
  return Number(value).toLocaleString('en-US');
}

function renderSummaryTile({ value, unit, label, hint }) {
  return `
    <div class="spawn-stat">
      <span class="spawn-stat-value"><b>${value}</b><small>${unit}</small></span>
      <span class="spawn-stat-label">${label}</span>
      <span class="spawn-stat-hint">${hint}</span>
    </div>`;
}

function renderStep(index, title, en, text) {
  return `
    <article class="spawn-step">
      <span class="spawn-step-index">${index}</span>
      <div class="spawn-step-copy">
        <h4>${title}<small>${en}</small></h4>
        <p>${text}</p>
      </div>
    </article>`;
}

function renderItemRow(def, poolSize) {
  return `
    <li class="spawn-item-row">
      <span class="spawn-item-main">
        <span class="spawn-item-icon" style="--item-color:${def.color}">
          <svg viewBox="0 0 24 24" aria-hidden="true">${def.icon}</svg>
        </span>
        <span class="spawn-item-name">${def.name}</span>
        <span class="spawn-item-value mono">${formatValue(def)}</span>
      </span>
      <span class="spawn-item-meta mono"><b>${def.count}</b> 件<em>${formatPercent(def.count, poolSize)}</em></span>
    </li>`;
}

function renderItemGroup(label, entries, poolSize) {
  if (entries.length === 0) return '';
  const count = entries.reduce((sum, [, def]) => sum + def.count, 0);
  const body = entries.length
    ? `<ul class="spawn-item-list">${entries.map(([, def]) => renderItemRow(def, poolSize)).join('')}</ul>`
    : '';
  return `
    <div class="spawn-group">
      <div class="spawn-group-head">
        <span>${label}</span>
        <b class="mono">${count} 件 · ${formatPercent(count, poolSize)}</b>
      </div>
      ${body}
    </div>`;
}

function renderRuleCard({ title, sub, count, tag, facts, note = '' }) {
  return `
    <article class="spawn-rule-card">
      <header>
        <div class="spawn-rule-title">
          <h4>${title}</h4>
          <span>${sub}</span>
        </div>
        <b class="mono">${count}</b>
      </header>
      <p class="spawn-rule-tag">${tag}</p>
      <dl class="spawn-facts">
        ${facts.map(([term, value]) => `<div><dt>${term}</dt><dd>${value}</dd></div>`).join('')}
      </dl>
      ${note ? `<p class="spawn-rule-note">${note}</p>` : ''}
    </article>`;
}

function renderToolCard(def, poolSize, mode) {
  const odds = def.packageChance != null
    ? `小包裹 ${formatPercent(def.packageChance, 1)}`
    : `×${def.count} · ${formatPercent(def.count, poolSize)}`;
  return `
    <article class="spawn-tool-card">
      <div class="spawn-tool-head">
        <span class="spawn-item-icon" style="--item-color:${def.color}">
          <svg viewBox="0 0 24 24" aria-hidden="true">${def.icon}</svg>
        </span>
        <span class="spawn-tool-name">${def.name}</span>
        <b class="mono">${odds}</b>
      </div>
      <p>${mode}</p>
    </article>`;
}

const TRINKET_BANDS = Object.freeze([
  { id: 'common', name: '常见', range: `${CURRENCY} 1–5`, test: (value) => value <= 5 },
  { id: 'uncommon', name: '少见', range: `${CURRENCY} 6–35`, test: (value) => value > 5 && value <= 35 },
  { id: 'fine', name: '珍贵', range: `${CURRENCY} 36–300`, test: (value) => value > 35 && value <= 300 },
  { id: 'rare', name: '稀有', range: `${CURRENCY} 301–1100`, test: (value) => value > 300 && value <= 1100 },
  { id: 'legend', name: '传说', range: `${CURRENCY} 1101 以上`, test: (value) => value > 1100 },
]);

const DIFFICULTY_CONTAINER_RULES = Object.freeze({
  casual: '仅藏有黄金项链的保险箱需要保密钥匙；井盖可按 <kbd>E</kbd> 读秒撬开，撬棍可直接打开',
  normal: '全部保险箱必须用 <b>保密钥匙</b> 打开；全部井盖必须用 <b>撬棍</b> 打开；小包裹、垃圾桶正常读秒',
  hard: '与正常难度一致：全部保险箱需 <b>保密钥匙</b>，全部井盖需 <b>撬棍</b>',
  sky: '与正常难度一致：全部保险箱需 <b>保密钥匙</b>，全部井盖需 <b>撬棍</b>；车道悬空见天空，车辆悬浮无轮（约半数车辆上方约 5.5 米处还会按概率叠加另一辆不同配色、相对向后错开约 4 米的悬浮车）；路口斑马线按固定周期交替，绿灯 17 秒与黄灯 1 秒（最后 1 秒提醒）期间显示并可在脚下隐形踏板行走，红灯期间与隐形踏板同时立即消失，两端短灯带同步显示绿 / 黄 / 红；NPC 上斑马线前会计算剩余时间是否足够走到对面，不够就在路缘等待下一轮，玩家不会获得延长，停留超过存在时间会随斑马线消失坠落；被车撞不会掉落背包物品（仍会受伤并被击退）；每次坠入空车道扣除 15 点生命上限（当前生命同步压到新上限），生命上限低于 50 时无法冲刺（仍可正常步行），生命上限降到 0 或以下立即按生命归零判负',
});

function renderDifficultyHelp() {
  const cards = DIFFICULTY_ORDER.map((id) => {
    const def = DIFFICULTIES[id];
    const runSpeed = 7.1 * def.speedMultiplier;
    const runText = Number.isInteger(Math.round(runSpeed * 100) / 100) ? runSpeed.toFixed(1) : runSpeed.toFixed(2);
    const speedText = def.speedMultiplier === 1
      ? `100% · 疾走上限 ${runText} m/s`
      : `上限 ${Math.round(def.speedMultiplier * 100)}% · 疾走 ${runText} m/s（轻便布鞋 +25% 后为 7.1 m/s）`;
    const healthMax = Math.round(100 * def.maxHealthMultiplier);
    const heal = Math.max(1, Math.round(TOOL_TYPES.firstAid.heal * (def.firstAidHealMultiplier ?? 1)));
    const healthText = `${healthMax}（急救包回复 ${heal}，不超过上限）`;
    const coef = formatCoefficient(def.coefficient);
    return `
      <article class="spawn-diff-card" data-difficulty="${def.id}">
        <header>
          <div class="spawn-diff-title">
            <h4>${def.name}</h4>
            <span>${def.en}</span>
          </div>
          <b class="spawn-diff-coef">${coef}<small>得分系数</small></b>
        </header>
        <dl class="spawn-facts">
          <div><dt>容器</dt><dd>${DIFFICULTY_CONTAINER_RULES[id]}</dd></div>
          <div><dt>移速</dt><dd>${speedText}</dd></div>
          <div><dt>生命</dt><dd>${healthText}</dd></div>
          <div><dt>得分</dt><dd>最终得分 = 本局总估值 × ${def.coefficient}</dd></div>
        </dl>
      </article>`;
  }).join('');
  return `
    <div class="spawn-subhead spawn-subhead--first">
      <h4>游戏难度 <small>DIFFICULTY</small></h4>
      <span>单人：首页「单人难度」选择 · 双人：房主在准备界面选择并同步给队友</span>
    </div>
    <div class="spawn-difficulty-grid">${cards}</div>
    <div class="spawn-callout spawn-diff-callout">
      <span class="spawn-callout-mark" aria-hidden="true">↗</span>
      <p><b>结算与评级：</b>单人的最终得分 = 本局总估值 × 得分系数；双人的最终得分 = 两人得分之和 × 0.6 × 得分系数（两人各自得分显示背包原始估值）。D / C / B / A / S 的分档阈值与称号<b>不随难度变化</b>，按乘系数后的最终得分判定；生命归零为 F 级；得分率按同一口径计算。难度在组队大厅的准备界面由房主（玩家 1）确定，回合开始后不可更改。单人结算页提供“退出到主界面”按钮。</p>
    </div>`;
}

function renderDifficultyTab() {
  return `
    <p class="spawn-hub-lede">
      四档难度并列选择：容器规则、移速与生命上限、得分系数，以及天空难度的浮空城市与坠落惩罚见下方卡片。
      <span class="spawn-inline-note">单人难度在首页选择，双人难度由房主在准备界面确定并同步给队友。</span>
    </p>
    ${renderDifficultyHelp()}`;
}

function renderOverview({ treasure, totalContainers, vendingCount, wishMaxMinutes }) {
  return `
    <p class="spawn-hub-lede">
      这里汇总了本作的玩法规则与当前生成表；四档难度的详细规则请查看「难度」栏。城市布局由种子决定；每局开始时，小物、容器内容和交换报价都会重新洗牌。
      先看这一页的四步玩法，知道该把时间花在哪里。
    </p>
    <div class="spawn-subhead spawn-subhead--first">
      <h4>一局怎么玩 <small>HOW TO PLAY</small></h4>
      <span>搜索、开启、交换与许愿共用一份 10:00 倒计时</span>
    </div>
    <div class="spawn-steps">
      ${renderStep('01', '低头找', 'GROUND', `全城有 <b>${formatCount(treasure.groundItemCount)}</b> 件地面小物，分成 <b>${treasure.pileCount}</b> 个堆位，每堆 2 件。树根、长椅、花池和街角都比路中央更容易有东西。`)}
      ${renderStep('02', '动手开', 'CONTAINERS', `保险箱、小包裹、垃圾桶、井盖共 <b>${formatCount(totalContainers)}</b> 处。休闲难度下走近按 <kbd>E</kbd> 原地等待；正常 / 困难 / 天空难度下保险箱必须用保密钥匙、井盖必须用撬棍。等待期间电脑端可按 <kbd>X</kbd> 取消，手机端长按读秒弹窗 2 秒可取消并清零已读秒数。万能开锁器让需要等待的开启缩短 ${Math.round(EQUIP_TYPES.lockpick.unlockSpeedup * 100)}%。小型扫描仪只由小包裹 ${formatPercent(SPAWN_RULES.packageScannerChance, 1)} 概率产出，装备后准星对准约 ${SPAWN_RULES.scannerRange} 米内未开启的保险箱，会显示箱内物品约值（保留 ${SPAWN_RULES.scannerSignificantDigits} 位有效数字）。`)}
      ${renderStep('03', '换一换', 'BARTER', `<b>${TRADE_RULES.npcCount}</b> 位带「!」的居民每人每局收一次，<b>${vendingCount}</b> 台贴墙售卖机中价值差 ≤ ${VENDING_RULES.singleTradeValueGap} 的不限次数、超过 ${VENDING_RULES.singleTradeValueGap} 的只能换 1 次。双方都不按价值报价：可能赚，也可能亏。`)}
      ${renderStep('04', '许个愿', 'WISH', `公园中央水池每局最多投 <b>${WISH_RULES.limit}</b> 次，合计最多延长 <b>+${WISH_RULES.maxExtension} 秒</b>（${wishMaxMinutes} 分钟）。`)}
    </div>
    <div class="spawn-callout">
      <span class="spawn-callout-mark" aria-hidden="true">↔</span>
      <p><b>以物易物不按价值等价交换。</b>你可以用一枚玻璃弹珠换走一只旧怀表，也可能用金戒指换回一张旧车票。报价只描述物件本身，不替你算账。</p>
    </div>
    <div class="spawn-tipbar">
      <span>背包 <b>${SPAWN_RULES.bagCapacity}</b> 格</span>
      <span>装备栏 <b>${EQUIP_SLOTS}</b> 格 · 小侧包 +${EQUIP_TYPES.sideBag.bagBonus} 格（最高 ${SPAWN_RULES.bagCapacity + EQUIP_TYPES.sideBag.bagBonus} 格）</span>
      <span>小型扫描仪：小包裹 ${formatPercent(SPAWN_RULES.packageScannerChance, 1)} · 准星对准保险箱显示约值（${SPAWN_RULES.scannerSignificantDigits} 位有效数字）</span>
      <span>换回物计入估值，不计入“全部找齐”</span>
      <span>交谈、开包与提交时暂停计时</span>
    </div>`;
}

function renderLootTab({ treasure, trinkets, tools, equips, poolSize, trinketCount, toolCount, equipCount, minTrinketChance, maxTrinketChance, chanceFloor }) {
  const firstAidBase = TOOL_TYPES.firstAid.heal;
  const firstAidHard = Math.max(1, Math.round(firstAidBase * (DIFFICULTIES.hard.firstAidHealMultiplier ?? 1)));
  const firstAidMaxHard = Math.round(100 * DIFFICULTIES.hard.maxHealthMultiplier);
  const bands = TRINKET_BANDS.map((band) => ({
    ...band,
    entries: trinkets.filter(([, def]) => band.test(def.value)),
  })).filter((band) => band.entries.length > 0);

  return `
    <p class="spawn-hub-lede">
      同一副 <b>${poolSize}</b> 件的牌，决定了每件地面小物是什么。
      <span class="spawn-inline-note">件数越多，抽到的机会越大；高价值小物更稀有。</span>
    </p>
    <div class="spawn-tipbar spawn-tipbar--tight">
      <span>普通小物 <b>${trinketCount}</b> 件 · ${formatPercent(trinketCount, poolSize)}</span>
      <span>功能道具 <b>${toolCount}</b> 件 · ${formatPercent(toolCount, poolSize)}</span>
      <span>地面装备 <b>${equipCount}</b> 件 · ${formatPercent(equipCount, poolSize)}</span>
      <span>单类概率 <b>${minTrinketChance}–${maxTrinketChance}</b></span>
    </div>
    <p class="spawn-method">
      ${formatCount(treasure.pileCount)} 个堆位沿街区边缘、树根、路灯与长椅采样，避开车道、建筑内部、喷泉、出生点和已有容器；
      每个堆位按同一副牌依次放两件，因此某类物品的单件出现率 = 该类件数 ÷ ${poolSize}。
      任何小物的概率都不低于 ${chanceFloor}。
    </p>
    <div class="spawn-table-legend">
      <span>按价值分段</span>
      <span class="mono">物品 · 价值 · 池中件数 / 出现概率</span>
    </div>
    <div class="spawn-table">
      ${bands.map((band) => renderItemGroup(
        `<span class="spawn-band-name">${band.name}</span><em class="spawn-band-range mono">${band.range}</em>`,
        band.entries,
        poolSize,
      )).join('')}
    </div>
    <div class="spawn-note-line">
      <span>黄金项链（${formatValue(ITEM_TYPES.goldNecklace)}）不参与地面生成，只藏在一只上锁的保险箱里。</span>
      <span>小型扫描仪（装备）同样不参与地面生成，只出现在小包裹中：每个小包裹 ${formatPercent(SPAWN_RULES.packageScannerChance, 1)} 概率，${formatCount(treasure.packages.length)} 个包裹平均约 ${(treasure.packages.length * SPAWN_RULES.packageScannerChance).toFixed(1).replace(/\.0$/, '')} 台。</span>
    </div>
    <div class="spawn-subhead">
      <h4>功能道具与装备</h4>
      <span>地面池里的道具与装备不占背包格；左侧道具拾取即用，右侧装备占用 ${EQUIP_SLOTS} 格装备栏，小型扫描仪来自小包裹</span>
    </div>
    <div class="spawn-gear-columns">
      <section class="spawn-gear-col" aria-label="功能道具">
        <header class="spawn-gear-head">
          <h5>功能道具 <small>TOOLS</small></h5>
          <span>拾取后进入右侧功能栏 · 按数字键消耗</span>
        </header>
        <div class="spawn-tool-grid">
          ${renderToolCard(TOOL_TYPES.secretKey, poolSize, '拾取后按 <kbd>1</kbd> 直接开启保险箱，包括藏有黄金项链的那一只；正常 / 困难难度下所有保险箱都必须用它打开。')}
          ${renderToolCard(TOOL_TYPES.crowbar, poolSize, '拾取后按 <kbd>2</kbd> 直接撬开井盖；正常 / 困难难度下所有井盖都必须用它撬开。')}
          ${renderToolCard(TOOL_TYPES.scanner, poolSize, '拾取后按 <kbd>3</kbd>，20 秒内标出全城尚未拾取的撬棍与保密钥匙：按 <kbd>M</kbd> 打开的大地图显示全部目标，小地图也在原有局部视图中标出范围内的目标。')}
          ${renderToolCard(TOOL_TYPES.firstAid, poolSize, `拾取后按 <kbd>4</kbd> 回复 ${firstAidBase} 点生命值（不超过生命上限；困难难度上限为 ${firstAidMaxHard}，且回血减半为 ${firstAidHard} 点）；生命已满时不会消耗。`)}
        </div>
      </section>
      <section class="spawn-gear-col" aria-label="装备">
        <header class="spawn-gear-head">
          <h5>装备 <small>EQUIPMENT</small></h5>
          <span>装备栏 ${EQUIP_SLOTS} 格 · 最多同时装备 ${EQUIP_SLOTS} 件 · 可替换</span>
        </header>
        <div class="spawn-tool-grid">
          ${equips.map(([id, def]) => renderToolCard(def, poolSize, equipDescription(id, def))).join('')}
        </div>
      </section>
    </div>`;
}

function equipDescription(id, def) {
  if (def.bagBonus) {
    const uniqueNote = def.unique ? `每局最多装备 1 ${def.unique}${def.name}；` : '';
    return `占用 1 个装备栏，背包容量 +${def.bagBonus} 格；${uniqueNote}替换下来时，背包最后 ${def.bagBonus} 格里的物品会自动放回脚下。`;
  }
  if (def.damageReduction) {
    const stacked = 1 - (1 - def.damageReduction) ** 2;
    return `占用 1 个装备栏，受到的障碍物与车辆伤害减少 ${Math.round(def.damageReduction * 100)}%；可同时装备两件，叠乘后减伤 ${Math.round(stacked * 100)}%。`;
  }
  if (def.sprintBonus) {
    const uniqueNote = def.unique ? `每局最多装备 1 ${def.unique}${def.name}，不能同时穿两双；` : '';
    return `占用 1 个装备栏，疾走最高速度提高 ${Math.round(def.sprintBonus * 100)}%，起跑仍按统一的 1.25 秒加速曲线；${uniqueNote}`;
  }
  if (def.unlockSpeedup) {
    const uniqueNote = def.unique ? `每局最多装备 1 ${def.unique}${def.name}；` : '';
    return `占用 1 个装备栏，保险箱、小包裹与垃圾桶（以及休闲难度下的井盖）的等待开启时间缩短 ${Math.round(def.unlockSpeedup * 100)}%；${uniqueNote}与保密钥匙、撬棍的瞬间开启无关。`;
  }
  if (def.safeValueScan) {
    const uniqueNote = def.unique ? `每局最多装备 1 ${def.unique}${def.name}；` : '';
    return `占用 1 个装备栏。只出现在小包裹中：每个小包裹有 ${formatPercent(SPAWN_RULES.packageScannerChance, 1)} 概率额外开出一台（平均每 ${Math.round(1 / SPAWN_RULES.packageScannerChance)} 个包裹 1 台）；${uniqueNote}装备后准星对准约 ${SPAWN_RULES.scannerRange} 米内未开启的保险箱时，会在准星上方显示箱内物品的大致总价值（保留 ${SPAWN_RULES.scannerSignificantDigits} 位有效数字，隔墙不显示），不消耗、不占背包。`;
  }
  return def.hint || '';
}

function renderContainersTab({ treasure, safeChance, necklace }) {
  return `
    <p class="spawn-hub-lede">
      四类可开启物共用背包、小物焦点与“全部找齐”计数。
      <span class="spawn-inline-note">容器内容每局重抽，位置由当轮小物布局决定。</span>
    </p>
    <div class="spawn-card-grid">
      ${renderRuleCard({
        title: '保险箱',
        sub: 'SAFE',
        count: `${treasure.safes.length} 只`,
        tag: '楼间窄巷 · 小地图上显示为琥珀色标记',
        facts: [
          ['内容', `1–3 件，首件价值 ≥ ${SPAWN_RULES.safeMinTotalValue}${CURRENCY}`],
          ['耗时', `${SPAWN_RULES.safeOpenMin}–${SPAWN_RULES.safeOpenMax} 秒，箱内越贵锁得越久`],
          ['开启', '休闲：按 <kbd>E</kbd> 原地等待，保密钥匙可直接开启；正常 / 困难：必须使用保密钥匙'],
        ],
        note: `其中一只（${safeChance}）藏着 ${formatValue(necklace)} 的黄金项链，只能用保密钥匙打开；正常 / 困难难度下全部保险箱都只能用保密钥匙打开。`,
      })}
      ${renderRuleCard({
        title: '小包裹',
        sub: 'PARCEL',
        count: `${treasure.packages.length} 个`,
        tag: '便道与草坪 · 小地图不显示',
        facts: [
          ['内容', `1–3 件小物，总价值 ${SPAWN_RULES.packageMinValue}–${SPAWN_RULES.packageMaxValue}${CURRENCY}`],
          ['耗时', `固定 ${SPAWN_RULES.packageOpenTime} 秒`],
          ['开启', '按 <kbd>E</kbd> 原地开锁，没有捷径'],
          ['额外', `${formatPercent(SPAWN_RULES.packageScannerChance, 1)} 概率附带 1 台小型扫描仪（装备）`],
        ],
        note: `小物只生成总价值 ${SPAWN_RULES.packageMinValue}–${SPAWN_RULES.packageMaxValue}${CURRENCY} 的 1–3 件，通常用来补足背包或换取许愿次数。小型扫描仪只在小包裹中出现：每个包裹独立判定 ${formatPercent(SPAWN_RULES.packageScannerChance, 1)}（平均每 ${Math.round(1 / SPAWN_RULES.packageScannerChance)} 个包裹 1 台），单独占一个浮起位置、不占背包格。装备后准星对准未开启的保险箱即可看到箱内物品约值（保留 ${SPAWN_RULES.scannerSignificantDigits} 位有效数字）。`,
      })}
      ${renderRuleCard({
        title: '垃圾桶',
        sub: 'TRASH',
        count: `${treasure.trashCans.length} 个`,
        tag: `十字路口街角 · 每个路口最多 ${SPAWN_RULES.trashCanMaxPerIntersection} 个`,
        facts: [
          ['内容', `1–3 件，单件 ${SPAWN_RULES.trashCanMinValue}–${SPAWN_RULES.trashCanMaxValue}${CURRENCY}`],
          ['耗时', `固定 ${SPAWN_RULES.trashCanOpenTime} 秒`],
          ['开启', '按 <kbd>E</kbd> 翻找，没有工具能跳过'],
        ],
        note: '总价值不高，适合在附近没有别的目标时顺手一翻。',
      })}
      ${renderRuleCard({
        title: '井盖',
        sub: 'MANHOLE',
        count: `${treasure.manholes.length} 个`,
        tag: '街区人行道 · 未开启时留有暖色光点',
        facts: [
          ['内容', `1–2 件，单件 ${SPAWN_RULES.manholeMinValue}–${SPAWN_RULES.manholeMaxValue}${CURRENCY}`],
          ['耗时', `固定 ${SPAWN_RULES.manholeOpenTime} 秒`],
          ['识别', `约 ${SPAWN_RULES.manholeInteractRange} 米内，并且视线朝向井盖`],
          ['开启', '休闲：按 <kbd>E</kbd> 撬开，撬棍可直接打开；正常 / 困难：必须使用撬棍'],
        ],
        note: '单件价值下限比包裹高，但一次只开得出 1–2 件；休闲难度下撬棍能省下 15 秒，正常 / 困难难度下只能靠撬棍。',
      })}
    </div>`;
}

function renderTradeTab({ vendingCount, wishBaseChance, wishMaxChance, wishSecondsPer100 }) {
  return `
    <p class="spawn-hub-lede">
      两处交换点都不看物品价值，只看你愿不愿意。
      <span class="spawn-inline-note">换回的物件直接进入背包并计入估值，但不会计入“全部找齐”。</span>
    </p>
    <div class="spawn-card-grid">
      ${renderRuleCard({
        title: '街头居民',
        sub: 'RESIDENT',
        count: `${TRADE_RULES.npcCount} 位`,
        tag: '头顶悬浮感叹号 · 公园、中央大道与外围街区',
        facts: [
          ['范围', `${TRADE_RULES.interactRange} 米内，且位于视线前方约 ±60°`],
          ['规则', '只收指定的一件小物；回礼用材质、声音和来历描述，不标价格'],
          ['次数', '每人每局 1 次；交谈、打开背包与提交期间暂停计时'],
        ],
        note: '想要的小物是固定的，回礼每局重抽。看描述猜价值，是这场交换的一半乐趣。',
      })}
      ${renderRuleCard({
        title: '自动售卖机',
        sub: 'VENDING',
        count: `${vendingCount} 台`,
        tag: '沿临街墙面生成 · 背面贴墙，不挡住便道',
        facts: [
          ['索取', '前面板写明本机要收的一件小物'],
          ['回礼', '一枚封签胶囊，内容随机且不按价值配平'],
          ['次数', `价值差（索取与回礼之差）≤ ${VENDING_RULES.singleTradeValueGap} 的机器不限交换次数；超过 ${VENDING_RULES.singleTradeValueGap} 的本局只能换 1 次`],
        ],
        note: `每台机器本局给出的胶囊内容固定，可能亏损，也可能获利；价值差超过 ${VENDING_RULES.singleTradeValueGap} 的机器换完一次就停用，关掉背包后也不能再用。`,
      })}
    </div>
    <div class="spawn-subhead">
      <h4>中央水池许愿</h4>
      <span>每局最多 ${WISH_RULES.limit} 次 · 合计最多 +${WISH_RULES.maxExtension} 秒</span>
    </div>
    ${renderRuleCard({
      title: '晚风的回应',
      sub: 'WISH',
      count: `+${WISH_RULES.maxExtension} 秒`,
      tag: '公园中央水池 · 投入背包里的小物',
      facts: [
        ['概率', `${wishBaseChance}%–${wishMaxChance}%，投入物价值越高越容易被听见`],
        ['时长', `${WISH_RULES.baseSeconds} 秒起；价值每 100${CURRENCY} 再 +${wishSecondsPer100} 秒，单次最多 ${WISH_RULES.maxSeconds} 秒`],
        ['消耗', '无论成败，投入的小物都会离开背包与总估值'],
      ],
      note: `两次许愿的延长合计封顶；双人模式下许愿延长为单人模式的一半（合计最多 +${Math.floor(WISH_RULES.maxExtension * WISH_RULES.coopSecondsScale)} 秒）；背包里的同一个按钮会在水池旁显示“许愿”。`,
    })}`;
}

function renderSpawnInfo({
  treasure, trinkets, tools, equips, poolSize, vendingCount,
}) {
  const trinketCount = trinkets.reduce((sum, [, def]) => sum + def.count, 0);
  const toolCount = tools.reduce((sum, [, def]) => sum + def.count, 0);
  const equipCount = equips.reduce((sum, [, def]) => sum + def.count, 0);
  const trinketCounts = trinkets.map(([, def]) => def.count);
  const minTrinketChance = formatPercent(Math.min(...trinketCounts), poolSize);
  const maxTrinketChance = formatPercent(Math.max(...trinketCounts), poolSize);
  const chanceFloor = formatPercent(SPAWN_RULES.minTrinketChance, 1);
  const safeCount = treasure.safes.length;
  const safeChance = formatPercent(1, safeCount);
  const necklace = ITEM_TYPES.goldNecklace;
  const totalContainers = treasure.safes.length + treasure.packages.length
    + treasure.trashCans.length + treasure.manholes.length;
  const wishBaseChance = Math.round(WISH_RULES.baseChance * 100);
  const wishMaxChance = Math.round(WISH_RULES.maxChance * 100);
  const wishSecondsPer100 = Math.round(WISH_RULES.secondsPerValue * 100);
  const wishMaxMinutes = WISH_RULES.maxExtension / 60;
  const traderWants = TRADER_ROLES
    .map((role) => `${role.name}想要${ITEM_TYPES[role.wantsTypeId].name}`)
    .join(' · ');

  return `
    <div class="spawn-summary" aria-label="生成概览">
      ${renderSummaryTile({
        value: formatCount(treasure.groundItemCount), unit: '件',
        label: '地面小物', hint: `${treasure.pileCount} 个堆位 · 每堆 2 件`,
      })}
      ${renderSummaryTile({
        value: formatCount(totalContainers), unit: '处',
        label: '可开启容器', hint: `保险箱 ${safeCount} · 包裹 ${treasure.packages.length} · 垃圾桶 ${treasure.trashCans.length} · 井盖 ${treasure.manholes.length}`,
      })}
      ${renderSummaryTile({
        value: `${TRADE_RULES.npcCount + vendingCount}`, unit: '处',
        label: '以物易物', hint: `${TRADE_RULES.npcCount} 位居民 · ${vendingCount} 台自动售卖机`,
      })}
      ${renderSummaryTile({
        value: `+${WISH_RULES.maxExtension}`, unit: '秒',
        label: '许愿延长', hint: `每局 ${WISH_RULES.limit} 次 · 公园中央水池`,
      })}
    </div>

    <div class="spawn-tabs" role="tablist" aria-label="帮助分类">
      <button id="spawnTabOverview" class="spawn-tab is-active" type="button" role="tab" aria-selected="true" aria-controls="spawnPanelOverview" data-spawn-tab="overview" tabindex="0"><span>总览</span><small>OVERVIEW</small></button>
      <button id="spawnTabDifficulty" class="spawn-tab" type="button" role="tab" aria-selected="false" aria-controls="spawnPanelDifficulty" data-spawn-tab="difficulty" tabindex="-1"><span>难度</span><small>DIFFICULTY</small></button>
      <button id="spawnTabLoot" class="spawn-tab" type="button" role="tab" aria-selected="false" aria-controls="spawnPanelLoot" data-spawn-tab="loot" tabindex="-1"><span>小物生成</span><small>LOOT</small></button>
      <button id="spawnTabContainers" class="spawn-tab" type="button" role="tab" aria-selected="false" aria-controls="spawnPanelContainers" data-spawn-tab="containers" tabindex="-1"><span>可开启物</span><small>CONTAINERS</small></button>
      <button id="spawnTabTrade" class="spawn-tab" type="button" role="tab" aria-selected="false" aria-controls="spawnPanelTrade" data-spawn-tab="trade" tabindex="-1"><span>交换与许愿</span><small>TRADE</small></button>
    </div>

    <div class="spawn-panels">
      <section id="spawnPanelOverview" class="spawn-panel" role="tabpanel" aria-labelledby="spawnTabOverview" data-spawn-panel="overview">
        ${renderOverview({ treasure, totalContainers, vendingCount, wishMaxMinutes })}
      </section>
      <section id="spawnPanelDifficulty" class="spawn-panel" role="tabpanel" aria-labelledby="spawnTabDifficulty" data-spawn-panel="difficulty" hidden>
        ${renderDifficultyTab()}
      </section>
      <section id="spawnPanelLoot" class="spawn-panel" role="tabpanel" aria-labelledby="spawnTabLoot" data-spawn-panel="loot" hidden>
        ${renderLootTab({ treasure, trinkets, tools, equips, poolSize, trinketCount, toolCount, equipCount, minTrinketChance, maxTrinketChance, chanceFloor })}
      </section>
      <section id="spawnPanelContainers" class="spawn-panel" role="tabpanel" aria-labelledby="spawnTabContainers" data-spawn-panel="containers" hidden>
        ${renderContainersTab({ treasure, safeChance, necklace })}
      </section>
      <section id="spawnPanelTrade" class="spawn-panel" role="tabpanel" aria-labelledby="spawnTabTrade" data-spawn-panel="trade" hidden>
        ${renderTradeTab({ vendingCount, wishBaseChance, wishMaxChance, wishSecondsPer100 })}
        <p class="spawn-trader-wants">居民想要的小物：<span class="mono">${traderWants}</span></p>
      </section>
    </div>

    <p class="spawn-footnote">
      以上规则与数字读取自当前版本与生成表 · 换局后小物、容器内容与两份报价都会重新洗牌
    </p>`;
}

function setupTabs(body) {
  const tabs = [...body.querySelectorAll('[data-spawn-tab]')];
  const panels = [...body.querySelectorAll('[data-spawn-panel]')];
  if (tabs.length === 0 || panels.length === 0) return;

  const activate = (name, { focus = false } = {}) => {
    for (const tab of tabs) {
      const active = tab.dataset.spawnTab === name;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      if (active && focus) tab.focus({ preventScroll: true });
    }
    for (const panel of panels) {
      panel.hidden = panel.dataset.spawnPanel !== name;
      panel.classList.toggle('is-visible', panel.dataset.spawnPanel === name);
    }
  };

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activate(tab.dataset.spawnTab));
    tab.addEventListener('keydown', (event) => {
      let next = null;
      if (event.code === 'ArrowRight' || event.code === 'ArrowDown') {
        next = (index + 1) % tabs.length;
      } else if (event.code === 'ArrowLeft' || event.code === 'ArrowUp') {
        next = (index - 1 + tabs.length) % tabs.length;
      } else if (event.code === 'Home') {
        next = 0;
      } else if (event.code === 'End') {
        next = tabs.length - 1;
      }
      if (next == null) return;
      event.preventDefault();
      activate(tabs[next].dataset.spawnTab, { focus: true });
    });
  });

  activate(tabs[0].dataset.spawnTab);
}

export function initSpawnInfo(treasure, vending = null) {
  const toggle = document.getElementById('spawnInfoBtn');
  const overlay = document.getElementById('spawnInfo');
  const body = document.getElementById('spawnInfoBody');
  const closeBtn = document.getElementById('spawnInfoClose');
  const backdrop = document.getElementById('spawnInfoBackdrop');
  if (!toggle || !overlay || !body || !closeBtn || !backdrop) return;

  // The panel doubles as the odds table: list trinkets by rising value so the
  // falling chance curve reads top to bottom.
  const trinkets = Object.entries(ITEM_TYPES)
    .filter(([, def]) => !def.safeOnly)
    .sort(([, a], [, b]) => a.value - b.value || b.count - a.count);
  const tools = Object.entries(TOOL_TYPES);
  const equips = Object.entries(EQUIP_TYPES);
  const poolSize = [...trinkets, ...tools, ...equips]
    .reduce((sum, [, def]) => sum + def.count, 0);
  const vendingCount = vending?.machines?.length ?? VENDING_RULES.count;

  body.innerHTML = renderSpawnInfo({ treasure, trinkets, tools, equips, poolSize, vendingCount });

  // Keep the stat strip and tabs outside the scrolling panel so they stay
  // put while a long odds table scrolls underneath, and so the tab bar never
  // sits in a sticky compositor layer.
  const card = overlay.querySelector('.spawn-info-card');
  const summary = body.querySelector('.spawn-summary');
  const tabs = body.querySelector('.spawn-tabs');
  if (card && summary && tabs) {
    const chrome = document.createElement('div');
    chrome.className = 'spawn-info-chrome';
    chrome.append(summary, tabs);
    card.insertBefore(chrome, body);
  }
  setupTabs(card || body);

  let isOpen = false;
  let lastFocus = null;

  const close = () => {
    if (!isOpen) return;
    isOpen = false;
    overlay.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    if (lastFocus && typeof lastFocus.focus === 'function') {
      lastFocus.focus({ preventScroll: true });
    }
  };

  const open = () => {
    if (isOpen) return;
    isOpen = true;
    lastFocus = document.activeElement;
    overlay.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    closeBtn.focus({ preventScroll: true });
  };

  toggle.addEventListener('click', () => {
    if (isOpen) close();
    else open();
  });
  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', close);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });

  document.addEventListener('keydown', (event) => {
    if (!isOpen) return;
    if (event.code === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.code === 'Tab') {
      // Keep focus inside the dialog and let the tabs participate.
      const focusables = [...overlay.querySelectorAll('button:not([disabled])')]
        .filter((element) => element.offsetParent !== null);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && (active === first || !overlay.contains(active))) {
        event.preventDefault();
        last.focus();
      }
    }
  });
}
