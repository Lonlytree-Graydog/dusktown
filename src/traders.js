import { ITEM_TYPES } from './collectibles.js';

// Ten of the 110 walkers are marked with a floating "!" and carry one item
// each. They ask for one specific trinket and describe what they will hand back
// in return. The description never states a price; it points at the object's
// material, sound or story, so a careful reader can compare it with the known
// value of the requested trinket. The offer itself is only revealed when the
// exchange is submitted.
export const TRADE_RULES = Object.freeze({
  // Must match `TRADER_ROLES.length` and the number of paths listed in
  // pedestrians.js `NPC_PATH_INDICES`.
  npcCount: 10,
  // A deliberately short talk radius: it keeps a trader from being picked up
  // while walking past and stops two nearby people from both qualifying.
  interactRange: 2.4,
  // Traders turn and wait for the player at this distance, just outside the
  // range where the conversation prompt appears.
  noticeRange: 3.0,
  // Minimum cosine between the player's view heading and the direction to a
  // trader for that trader to be selectable (cos 60°: must be in view, not at
  // the player's side or behind).
  minFacing: 0.5,
});

export const TRADER_ROLES = Object.freeze([
  {
    id: 'watchmaker',
    name: '罗师傅',
    role: '巷口修表匠',
    avatar: '罗',
    wantsTypeId: 'padlock',
    wantLine: '我什么旧家伙都修。要是你手里有一把铜锁，拿来给我看看——锁芯里的事，我最懂。',
    offerIntro: '工具箱最底下压着一件东西，今天倒想拿出来让人看看——',
    question: '一把铜锁，换它，成不成？',
    waitLine: '没有铜锁也不打紧，我这儿还有别的活儿要忙。',
    thanks: '罗师傅用袖口擦了擦手，才把东西递给你。',
  },
  {
    id: 'postman',
    name: '小季',
    role: '骑邮包的邮差',
    avatar: '季',
    wantsTypeId: 'envelope',
    wantLine: '我今天送丢了一封旧信，信封不知道去哪了。你要是见过一只旧信封，一定告诉我。',
    offerIntro: '邮包底下还压着一件东西，本来想留到下班——',
    question: '一只旧信封，换我这件东西，你愿意吗？',
    waitLine: '小季耸耸肩：没有旧信封？那我再沿街找找。',
    thanks: '小季把东西往你手里一塞，又匆匆去追下一班车了。',
  },
  {
    id: 'busker',
    name: '阿遥',
    role: '街角唱歌的人',
    avatar: '遥',
    wantsTypeId: 'cassette',
    wantLine: '我想再听一遍那盘旧磁带。原来的被我听断了，副歌后面本来还有一段风声。',
    offerIntro: '琴盒里有一件东西，跟着我走了很多地方——',
    question: '一盘旧磁带，你愿意换给我吗？',
    waitLine: '阿遥拨了下琴弦：没有磁带？那我先唱别的。',
    thanks: '阿遥把东西放进你手里，自己先笑了，像是想起了某句歌词。',
  },
  {
    id: 'grandma',
    name: '沈阿婆',
    role: '公园里的老邻居',
    avatar: '沈',
    wantsTypeId: 'ticket',
    wantLine: '我在这条长椅上坐了很多个黄昏。要是你碰巧捡到一张旧车票，替我留着吧——我想再听听它被收进票夹的声音。',
    offerIntro: '我篮子里有件东西，放了很久，今天想交给一个愿意听我说话的人——',
    question: '你愿意拿一张旧车票来换吗？',
    waitLine: '沈阿婆看了看你的口袋：没有车票也没关系，黄昏还长。',
    thanks: '沈阿婆把东西放进你手心，轻轻捏了捏，像是终于把一件旧事放下了。',
  },
  {
    id: 'bookseller',
    name: '老温',
    role: '旧书摊主',
    avatar: '温',
    wantsTypeId: 'newspaper',
    wantLine: '我想给一摞旧书垫个底，缺一张当年的报纸。纸要旧，字要还在。',
    offerIntro: '书摊底下有件旧物，我一直没想好该卖给谁——',
    question: '拿一张旧报纸来，它就归你。',
    waitLine: '老温摆摆手：报纸没有？那先翻翻书吧。',
    thanks: '老温把东西包进一张牛皮纸，动作慢得像在给旧书封底。',
  },
  {
    id: 'florist',
    name: '棠姐',
    role: '花摊老板娘',
    avatar: '棠',
    wantsTypeId: 'stamp',
    wantLine: '有位老客人托我寄一封很远的信，邮票要旧的那种。你要是找到一枚，给我留一留。',
    offerIntro: '花架后面收着一件旧物，和花不搭，却一直没扔——',
    question: '一枚旧邮票，换它，行吗？',
    waitLine: '棠姐笑着摇头：没有邮票？那先闻闻花吧。',
    thanks: '棠姐把东西递过来，顺手从桶里抽了一枝花，别在你衣角。',
  },
  {
    id: 'lamplighter',
    name: '顾伯',
    role: '点亮街灯的人',
    avatar: '顾',
    wantsTypeId: 'matchbox',
    wantLine: '天黑前我要把沿街的灯一盏盏点亮，可火柴受了潮，划三根才着。你要是拾到一只旧火柴盒，给我留一留。',
    offerIntro: '我那盏旧灯底下挂着件小东西，吹了好些年的风——',
    question: '一只火柴盒，换它，你看行吗？',
    waitLine: '顾伯把火柴在袖口上蹭了蹭：没有火柴盒？那我先借东家的灯。',
    thanks: '顾伯把东西递过来，指尖还留着一点灯油的味道。',
  },
  {
    id: 'seamstress',
    name: '许娘',
    role: '巷尾裁缝',
    avatar: '许',
    wantsTypeId: 'button',
    wantLine: '有件旧外套缺一颗扣子，针线盒翻遍了也没配上。你要是拾到一颗旧纽扣，替我留着吧。',
    offerIntro: '裁缝台抽屉里收着件小东西，跟针线不搭，却一直没舍得扔——',
    question: '一颗旧纽扣，换它，好不好？',
    waitLine: '许娘把线咬断：没有纽扣？那件外套就先挂着吧。',
    thanks: '许娘把东西用碎布包好，塞进你手里。',
  },
  {
    id: 'ferryman',
    name: '老柴',
    role: '渡口的看船人',
    avatar: '柴',
    wantsTypeId: 'whistle',
    wantLine: '雾起来的时候，我得吹哨子招呼晚班船。旧的那只掉进水里了，你要是听见哪儿有一声闷闷的哨响……',
    offerIntro: '船舱里收着一件东西，跟水声待久了——',
    question: '一只铁皮哨子，换它，愿意吗？',
    waitLine: '老柴望了望河面：没有哨子？那我先挥灯。',
    thanks: '老柴把东西放在你掌心，顺手替你拢了拢被风吹乱的衣领。',
  },
  {
    id: 'nightCook',
    name: '驼叔',
    role: '夜市摊主',
    avatar: '驼',
    wantsTypeId: 'spoon',
    wantLine: '摊子上缺一把顺手的小勺，盛汤那把前天断了柄。你要是拾到一把旧的，我拿东西跟你换。',
    offerIntro: '汤锅底下压着件物件，跟这摊子不太相干——',
    question: '一把小汤匙，换它，行不行？',
    waitLine: '驼叔掀开锅盖闻了闻：没有勺子？那我先拿碗沿凑合。',
    thanks: '驼叔把东西裹进油纸递给你，又添了一勺热汤。',
  },
]);

// The offers are drawn from six value bands. With ten traders each band is
// dealt once before the first four bands repeat. Values are never shown in the
// conversation; the clue below is the only description the player gets before
// deciding. Each line leans on material, sound or context rather than on a
// price label, so the object still has to be recognised.
const ITEM_CLUES = Object.freeze({
  ticket: '一张边角卷起来的旧纸片，背面用铅笔写着一个看不清的站名。',
  marble: '一颗圆圆的玻璃珠，里面封着一小截晚霞似的颜色。',
  ginkgo: '一片扇形的黄叶，夹在旧书里压得平平整整。',
  cap: '一枚边缘被撬得发亮的小铁盖，内侧还留着一点汽水的甜味。',
  button: '一颗小圆扣，背面缠着一截同色的线头。',
  chalk: '一截短短的粉笔头，只够在墙上写一个字。',
  clip: '一根弯了两折的细铁丝，亮得能别住几页纸。',
  stamp: '一张四角带着细齿的小纸片，图案是一艘很小的帆船。',
  pebble: '一颗被河水磨圆的小石头，握在掌心里刚刚好。',
  hairpin: '一枚黑色的小夹子，漆掉了一小块，弹簧还紧。',
  cassette: '一只扁扁的塑料盒子，里面的磁带轴还转得动。',
  bell: '一只小铜铃，轻轻一晃，声音细得像远处的风铃。',
  matchbox: '一只小纸盒，盒面上印着一家早已关门的旅馆。',
  lipstick: '一支旋出来一截红色的膏体，壳子边缘磨旧了。',
  spoon: '一把小银匙，匙柄上刻着一个褪了色的字。',
  padlock: '一只沉手的黄铜疙瘩，锁眼里没有锈。',
  envelope: '一只旧纸封，封口处压着一道很浅的折痕。',
  photo: '一张带白边的小照片，画面里是很多年前的同一条街。',
  key: '一把黄铜小钥匙，匙齿很新，像是刚配的。',
  watch: '一只圆圆的旧银壳，贴近耳朵还能听见细密的走针声。',
  ring: '一枚指环，石头红得像谁袖口里漏出来的一小片火。',
  earring: '一对小耳坠，珠子在暮色里泛着很软的光。',
  coin: '一枚圆形的旧银片，边缘磨得圆润，图案已经看不清了。',
  lighter: '一只银壳小盒子，合上时会轻轻咔哒一声，盖缝里透出一点汽油味。',
  newspaper: '一张日期比这条街还老的纸，折痕里还夹着旧墨味。',
  whistle: '一只铁皮小哨，吹起来声音发闷，却传得很远。',
});

// One type from each band is handed to one trader. Band 0 is pocket lint,
// band 5 is the red ring; where each lands is reshuffled every round.
const OFFER_TIERS = Object.freeze([
  ['marble', 'ginkgo', 'cap', 'chalk', 'clip', 'pebble'],
  ['button', 'newspaper', 'ticket', 'hairpin', 'matchbox', 'whistle', 'envelope'],
  ['cassette', 'spoon', 'stamp', 'padlock', 'key', 'bell'],
  ['lipstick', 'photo', 'coin'],
  ['lighter', 'watch', 'earring'],
  ['ring'],
]);

// The trader's manner is a second, softer clue. It never names a price or says
// "this is worth more than yours"; it only tells the player how much the thing
// means to the person holding it.
const QUALITY_LINES = Object.freeze([
  '你若用得上，就当替我腾个地方；它在我这儿搁得太久了。',
  '算不上什么好东西，可也不是随手就能捡到的。',
  '在我这儿放了些年头，多少算件像样的旧物。',
  '我一直把它收在最里层，今天倒愿意拿出来给人看看。',
  '这东西不好随便拿出来给人瞧；你若真想要，可得想清楚。',
  '我把它掂在手里犹豫了半天；这样的交换不常有，你别急着应。',
]);

function itemDef(typeId) {
  return ITEM_TYPES[typeId] || null;
}

export function buildTraderTrades(rng) {
  const tierOrder = rng.shuffle(OFFER_TIERS.map((_, index) => index));
  const usedOffers = new Set();
  // The ten traders repeat four of the six bands. Prefer an unused item from
  // the assigned band and widen to neighbouring bands if it is exhausted, so
  // the round's ten offers stay distinct and each manner line still matches
  // the value band of the item it describes.
  const pickOffer = (tier, role) => {
    for (let step = 0; step < OFFER_TIERS.length; step++) {
      const band = (tier + step) % OFFER_TIERS.length;
      const pool = OFFER_TIERS[band].filter((typeId) => (
        typeId !== role.wantsTypeId && !usedOffers.has(typeId)
      ));
      if (pool.length > 0) {
        const typeId = rng.pick(pool);
        usedOffers.add(typeId);
        return { typeId, tier: band };
      }
    }
    return { typeId: rng.pick(OFFER_TIERS[tier]), tier };
  };
  return TRADER_ROLES.map((role, index) => {
    const tier = tierOrder[index % tierOrder.length];
    const offer = pickOffer(tier, role);
    const wantsDef = itemDef(role.wantsTypeId);
    const offerDef = itemDef(offer.typeId);
    const clue = ITEM_CLUES[offer.typeId] || '它被人小心地收着，边角都还完好。';
    const quality = QUALITY_LINES[offer.tier] || QUALITY_LINES[0];
    return {
      roleIndex: index,
      id: role.id,
      name: role.name,
      role: role.role,
      avatar: role.avatar,
      wantsTypeId: role.wantsTypeId,
      wantsDef,
      offerTypeId: offer.typeId,
      offerDef,
      offerLine: `${role.offerIntro}${clue}${quality}`,
      speech: [role.wantLine, `${role.offerIntro}${clue}`, quality, role.question],
      waitLine: role.waitLine,
      thanks: role.thanks,
    };
  });
}
