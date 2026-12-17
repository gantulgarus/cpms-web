/**
 * Mock өгөгдлийн сан — API гэрээний дагуу.
 *
 * `work-types.json` (Хавсралт-2-оос гаргасан 47 ажлын төрөл) дээр тулгуурлан
 * бодит хэмжээний блокуудыг үүсгэнэ. Анхны блок нь 17 давхар, 144 айл,
 * ~3,290 WorkItem — UI-г ЖИНХЭНЭ хэмжээнд шалгахад зориулав. 5 мөртэй mock
 * дээр бүх зүйл сайхан харагддаг; хуучин системийг унагасан асуудлууд яг энэ хэмжээнд
 * илэрдэг.
 *
 * Санамсаргүй утга бүр seed-тэй (mulberry32) тул дахин ачаалахад өгөгдөл
 * өөрчлөгдөхгүй. Явцын бичлэг, шалгалтыг урьдчилж хадгалахгүй — шаардсан үед
 * WorkItem-ийн seed-ээс дахин үүсгэнэ.
 */
import rawWorkTypes from "./work-types.json";
import {
  CONTRACTOR_CATEGORIES,
  CONTRACTOR_STATUSES,
  missingContractFields,
} from "@/lib/domain";
import type {
  Block,
  BlockDesign,
  Contractor,
  ContractorAttendance,
  Inspection,
  Job,
  Location,
  LocationLevel,
  Photo,
  ProgressEntry,
  ReviewState,
  WorkItem,
  WorkStatus,
  WorkType,
  WorkTypeGroup,
} from "@/lib/api/types";

interface RawWorkType {
  no: number;
  group: string;
  name: string;
  unit: string;
  level: string;
  plannedQty: number;
  estimated: boolean;
  holdPoint?: boolean;
  /** Төсвийн файлтай холбох түлхүүр — 58-аас 49 нь кодтой. */
  code?: string | null;
  codePart?: string | null;
}

const PROJECT_ID = "prj-inel-01";
const SEED_BLOCK_ID = "blk-a-01";
const PROJECT_START = "2026-03-01";
const UNIT_NAMES = ["А1", "А2", "B1", "B2", "C", "D1", "D2", "E1", "E2"];

/**
 * Явцын фронт — төсөл хаана явж байгааг заана (`order * 12 + давхар` нэгжээр).
 * Жижиг утга = барилга дөнгөж эхэлсэн, том утга = дуусах шатандаа.
 */
const PROGRESS_FRONT = 72;
/** Фронтын өргөн — энэ зурваст байгаа ажил хэсэгчлэн хийгдсэн байна. */
const PROGRESS_BAND = 22;

/** Детерминист PRNG — ижил seed → ижил дараалал. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Ажлын өдрөөр урагшлуулах — бямба, ням алгасна.
 *
 * Backend-ийн `TaktSchedule` мөн `addWeekdays` хэрэглэдэг. Зөрвөл дэлгэц
 * mock дээр өөр огноо, серверт өөр огноо харуулна.
 */
function addWeekdays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  let left = days;

  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) left--;
  }
  // Эхлэл нь амралтын өдөр байвал дараагийн ажлын өдөр рүү шилжинэ.
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) {
    d.setUTCDate(d.getUTCDate() + 1);
  }

  return d.toISOString().slice(0, 10);
}

/**
 * Хугацааны цонх — backend-ийн `TaktSchedule::window()`-тэй ЯГ ижил томьёо.
 *
 *   эхлэх  = эхлэл + (багийн дараалал + давхар) × давхрын хугацаа  [ажлын өдөр]
 *   дуусах = эхлэх + давхрын хугацаа − 1
 *
 * Барилгын түвшний ажил давхраар давтагдахгүй тул багийн бүх зурвасыг эзэлнэ.
 */
export function taktWindow(
  startDate: string,
  taktDays: number,
  floors: number,
  level: string,
  floorNo: number,
  order: number,
): { plannedStartDate: string; plannedEndDate: string } {
  const duration = level === "block" ? taktDays * Math.max(floors, 1) : taktDays;
  const offset = (Math.max(order, 0) + Math.max(floorNo, 0)) * taktDays;
  const plannedStartDate = addWeekdays(startDate, offset);

  return {
    plannedStartDate,
    plannedEndDate: addWeekdays(plannedStartDate, Math.max(duration - 1, 0)),
  };
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Тоо хэмжээг МЯНГАТЫН орон хүртэл — backend-ийн `round(\$x, 3)`-тай ижил.
 *
 * Урьд нь энд 2 орон байсан: mock 12.35 гэж хадгалахад жинхэнэ сервер
 * 12.347 гэж хадгалдаг байв. Дэлгэц mock дээр "ажиллаад" бодит дээр
 * өөр тоо харуулна — mock-ийн ач холбогдол тэр дор нь үгүй болно.
 */
const round = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Давхардахгүй mock id.
 *
 * `Date.now()` ганцаараа хангалтгүй: нэг миллисекундэд хоёр блок үүсгэвэл
 * ИЖИЛ id гарч, React-ийн `key` давхардаж, самбар дээр блокууд хоорондоо
 * холилдоно. Тоолуур нэмж баталгаажуулна.
 */
let idCounter = 0;
export function mockId(prefix: string): string {
  idCounter += 1;

  return `${prefix}-${Date.now().toString(36)}${idCounter.toString(36)}`;
}

// ---------------------------------------------------------------------------
// Мастер өгөгдөл
// ---------------------------------------------------------------------------
/** Нэвтрэх кодын дуусах хугацаа — тогтмол, эс бөгөөс өдөр бүр өөр утга гарна. */
const ACCESS_CODE_EXPIRES = "2027-08-17";

/**
 * Гүйцэтгэгчид — backend-ийн `DemoSeeder::createContractors`-тэй ИЖИЛ.
 *
 * Код нь ЗУРГААУЛАНД нь байна. Урьд нь зөвхөн `GOO-2026` байсан тул mock дээр
 * гүйцэтгэгчийн дэлгэц ганцхан компаниар л шалгагдаж, хүснэгтийн бусад мөр
 * кодгүй харагддаг байв — жинхэнэ сервер дээр бүгд кодтой байхад mock худлаа
 * хэлж байсан хэрэг.
 */
/**
 * Гүйцэтгэгчид — ангилал, төлөв, РД-тэйгээр.
 *
 * ХОЁР нь зориуд ДУТУУ: `ctr-5` РД-гүй, `ctr-6` гэрээ цуцлагдсан. Demo
 * бүх мөр нь төгс байвал «тохиролцоо бичих боломжгүй» ба «шинэ ажил
 * оноогдохгүй» гэсэн хоёр дэлгэц хэзээ ч шалгагдахгүй.
 */

const CONTRACTORS: Contractor[] = (
  [
    ["ctr-1", "Түшиг Констракшн", "Бетон, угсралт", "structure", "9911-2233", "TSH-2026", "1234567", "active"],
    ["ctr-2", "Мөнх Хишиг ХХК", "Өрлөг, шавардлага", "masonry", "9922-3344", "MNH-2026", "2345678", "active"],
    ["ctr-3", "Сүлд Фасад", "Фасад, цонх", "facade", "9933-4455", "SLD-2026", "3456789", "active"],
    ["ctr-4", "Эрчим Инженеринг", "Цахилгаан, сантехник", "mep", "9944-5566", "ERH-2026", "4567890", "active"],
    ["ctr-5", "Гоо Засал ХХК", "Дотор засал", "finishing", "9955-6677", "GOO-2026", null, "active"],
    ["ctr-6", "Ногоон Тохижилт", "Гадна ажил", "exterior", "9966-7788", "NGN-2026", "6789012", "terminated"],
  ] as const
).map(([id, name, tradeSpecialty, category, phone, accessCode, registrationNo, status]) => ({
  id,
  name,
  companyName: name,
  registrationNo,
  tradeSpecialty,
  category,
  categoryLabel: CONTRACTOR_CATEGORIES[category],
  status,
  statusLabel: CONTRACTOR_STATUSES[status],
  canTakeWork: status === "active",
  phone,
  bankName: registrationNo ? "Хаан банк" : null,
  bankAccount: registrationNo ? `50${registrationNo}` : null,
  accessCode,
  accessCodeExpiresAt: ACCESS_CODE_EXPIRES,
  hasValidAccessCode: true,
  missingContractFields: missingContractFields({
    registrationNo,
    phone,
    bankName: registrationNo ? "Хаан банк" : null,
    bankAccount: registrationNo ? `50${registrationNo}` : null,
  }),
}));

/**
 * Хяналт шалгалт хариуцдаг инженерүүд.
 *
 * Нэр, албан тушаал нь `cpms-api/database/data/staff.json`-оос — тэнд
 * «Тамир» нь гэрээний мэргэжилтэн атлаа хяналт хариуцдаг гэсэн БОДИТ
 * онцгой тохиолдол бий. Mock түүнийг хуулбарлах ёстой: эс бөгөөс дэлгэц
 * «хяналтын инженер» гэсэн нэг төрлийн хүнтэй тулгарна гэж бүтээгдэж,
 * жинхэнэ өгөгдөл дээр албан тушаал зөрөхөд ойлгомжгүй болно.
 *
 * `handler.ts` эдгээрийг хэрэглэгчийн жагсаалтад нэмнэ — хоёр файлд
 * тусад нь бичвэл id зөрж, оноолт чимээгүй тасарна.
 */
export const MOCK_INSPECTORS = [
  { id: "usr-insp-1", name: "Ц.Хулан", position: "Хяналтын инженер" },
  { id: "usr-insp-2", name: "Б.Сайхантамир", position: "Гэрээний мэргэжилтэн" },
  { id: "usr-insp-3", name: "Н.Сандагдорж", position: "Цахилгааны инженер" },
] as const;

/**
 * Ажлын бүлэг → хяналтын инженер.
 *
 * Төсвийн 64 мөрийн 36-д инженер ЗААГААГҮЙ. Тиймээс mock-д ч бүх бүлэг
 * хамрагдах ёсгүй — «Хариуцагчгүй» самбар хоосон байвал тэр дэлгэц хэзээ ч
 * шалгагдахгүй.
 */
const GROUP_INSPECTOR: Record<string, string | null> = {
  Угсралт: "usr-insp-1",
  Өрлөг: "usr-insp-1",
  Засал: "usr-insp-1",
  шал: "usr-insp-1",
  цахилгаан: "usr-insp-3",
  холбоо: "usr-insp-3",
  сантехник: "usr-insp-2",
  ХАС: "usr-insp-2",
};

/** Ажлын бүлэг → гүйцэтгэгч. Оноогдоогүй бүлэг null болно. */
const GROUP_CONTRACTOR: Record<string, string | null> = {
  "Газар шороо": "ctr-1",
  Угсралт: "ctr-1",
  Дээвэр: "ctr-1",
  Өрлөг: "ctr-2",
  Засал: "ctr-2",
  Фасад: "ctr-3",
  Цонх: "ctr-3",
  цахилгаан: "ctr-4",
  сантехник: "ctr-4",
  ХАС: "ctr-4",
  шал: "ctr-5",
  чулуу: "ctr-5",
  "гипсэн хана": "ctr-5",
  хаалга: "ctr-5",
  "Гадна ажил": "ctr-6",
};

/** Барилгын дараалал — эрт эхэлдэг бүлэг илүү дууссан байна. */
export const GROUP_ORDER: Record<string, number> = {
  "Газар шороо": 0,
  Угсралт: 1,
  Дээвэр: 2,
  Өрлөг: 3,
  Цонх: 4,
  Фасад: 5,
  цахилгаан: 5,
  сантехник: 5,
  ХАС: 6,
  "гипсэн хана": 6,
  Засал: 7,
  шал: 8,
  чулуу: 8,
  хаалга: 9,
  "Гадна ажил": 9,
};

// ---------------------------------------------------------------------------
// Загварууд — захиалагчийн 9 стандарт зураг төслийн дүрслэл
// ---------------------------------------------------------------------------
interface DesignSpec {
  id: string;
  name: string;
  purpose: string;
  floors: number;
  unitsPerFloor: number;
  /** Хоосон бол бүх ажлын төрөл орно. */
  excludeLevels?: LocationLevel[];
}

const DESIGN_SPECS: DesignSpec[] = [
  {
    id: "dsg-16-9",
    name: "16 давхар орон сууц · 9 айл",
    purpose: "Орон сууцны бүс",
    floors: 16,
    unitsPerFloor: 9,
  },
  {
    id: "dsg-12-6",
    name: "12 давхар орон сууц · 6 айл",
    purpose: "Орон сууцны бүс",
    floors: 12,
    unitsPerFloor: 6,
  },
  {
    id: "dsg-4-svc",
    name: "4 давхар үйлчилгээний барилга",
    purpose: "Худалдаа үйлчилгээ",
    floors: 4,
    unitsPerFloor: 0,
    excludeLevels: ["unit"],
  },
];

/**
 * Нэмэлт demo блокууд.
 *
 * Төсөл нь «75 барилгын цогцолбор» нэртэй атлаа ганц блоктой байсан тул
 * блокуудын жагсаалт, хянах самбарын харьцуулалт ганц мөр харуулж, тэр хоёр
 * дэлгэц юу хийдгээ огт илэрхийлдэггүй байв.
 *
 * `front` нь явцын фронт: блок бүр өөр шатанд байна — дуусах шатандаа, дунд,
 * дөнгөж эхэлсэн. Бүгд ижил хувьтай бол харьцуулалт утгагүй.
 */
const EXTRA_BLOCKS: {
  id: string;
  buildingNo: string;
  name: string;
  designId: string;
  front: number;
}[] = [
  {
    id: "blk-b-02",
    buildingNo: "19",
    name: "Б блок — 12 давхар орон сууц",
    designId: "dsg-12-6",
    front: 104,
  },
  {
    id: "blk-c-03",
    buildingNo: "20",
    name: "В блок — 12 давхар орон сууц",
    designId: "dsg-12-6",
    front: 34,
  },
  {
    id: "blk-s-04",
    buildingNo: "21",
    name: "Үйлчилгээний барилга — 4 давхар",
    designId: "dsg-4-svc",
    front: 70,
  },
];

// ---------------------------------------------------------------------------
// Үүсгэлт
// ---------------------------------------------------------------------------
interface MockDb {
  blocks: Block[];
  designs: BlockDesign[];
  locations: Location[];
  groups: WorkTypeGroup[];
  workTypes: WorkType[];
  workItems: WorkItem[];
  contractors: Contractor[];
  attendance: ContractorAttendance[];
  jobs: Map<string, Job>;
  byId: Map<string, WorkItem>;
  /** locationId → бүх удам (өөрөө орно) — includeDescendants шүүлтэд. */
  descendants: Map<string, Set<string>>;
}

let db: MockDb | null = null;

/** Техникийн давхрын зайнууд — төсвийн задаргааны хуудаснаас. */
const TECHNICAL_SPACES = [
  "Сууцны бус талбай-1",
  "Сууцны бус талбай-2",
  "Нийтийн эдэлбэр",
  "Шатны хонгил",
];

function buildLocations(
  blockId: string,
  blockName: string,
  floors: number,
  unitsPerFloor: number,
): Location[] {
  const rootId = `loc-${blockId}-root`;
  const out: Location[] = [
    {
      id: rootId,
      blockId,
      parentId: null,
      level: "block",
      name: blockName,
      path: blockName,
      sequenceNumber: -1,
    },
    {
      id: `loc-${blockId}-f-0`,
      blockId,
      parentId: rootId,
      level: "floor",
      name: "Зоорийн давхар",
      path: `${blockName} › Зоорийн давхар`,
      sequenceNumber: 0,
    },
  ];

  for (let f = 1; f <= floors; f++) {
    const floorId = `loc-${blockId}-f-${f}`;
    out.push({
      id: floorId,
      blockId,
      parentId: rootId,
      level: "floor",
      name: `${f}-р давхар`,
      path: `${blockName} › ${f}-р давхар`,
      sequenceNumber: f,
    });
    for (let i = 0; i < unitsPerFloor; i++) {
      const u = UNIT_NAMES[i % UNIT_NAMES.length];
      out.push({
        id: `loc-${blockId}-u-${f}-${u}`,
        blockId,
        parentId: floorId,
        level: "unit",
        name: u,
        path: `${blockName} › ${f}-р давхар › ${u}`,
        sequenceNumber: i,
      });
    }
  }

  /*
   * Техникийн давхар ба түүний дөрвөн зай — backend-ийн
   * `BlockLocationBuilder`-тэй ижил.
   *
   * ЯАГААД АЙЛ БИШ ВЭ: тэнд орон сууц байхгүй. Гэвч төсөвт тэр давхарт
   * шавардлага, замаска, эмульс зэрэг АЙЛЫН ТҮВШНИЙ ажил бүртгэгддэг тул
   * байршилгүй бол тоо хэмжээ нь хаана ч буухгүй.
   *
   * Дарааллын дугаар нь дээд давхраас хойш — байгаа давхруудынх хөдлөхгүй.
   */
  const techId = `loc-${blockId}-f-tech`;
  out.push({
    id: techId,
    blockId,
    parentId: rootId,
    level: "floor",
    name: "Техникийн давхар",
    path: `${blockName} › Техникийн давхар`,
    sequenceNumber: floors + 1,
  });

  /*
   * АЙЛГҮЙ барилгад зайнуудыг үүсгэхгүй — backend-ийн
   * `BlockLocationBuilder`-тэй ижил.
   *
   * Зайнууд нь АЙЛЫН түвшний байршил. Үйлчилгээний барилгад үүсгэвэл
   * «айлгүй блокт айлын ажил нэмж болохгүй» гэсэн дүрэм хүчингүй болно.
   */
  if (unitsPerFloor <= 0) return out;

  TECHNICAL_SPACES.forEach((name, i) => {
    out.push({
      id: `loc-${blockId}-t-${i}`,
      blockId,
      parentId: techId,
      level: "unit",
      name,
      path: `${blockName} › Техникийн давхар › ${name}`,
      sequenceNumber: i,
    });
  });

  return out;
}

/**
 * Demo өгөгдлийн төлөв.
 *
 * Demo-д ШАЛГАСАН нь баталсантай тэнцүү (эдгээр нь баталгаажсан ажлууд)
 * тул хүлээгдэж буй хэсэг нь 1-Р ШАТАД байна: мэдээлсэн ч хараахан
 * шалгагдаагүй. Хэрэв `pending_approval` гэж тавибал «шалгасан нь
 * баталснаас бага» гэсэн боломжгүй төлөв үүснэ.
 */
function deriveState(planned: number, reported: number, accepted: number, returned: boolean) {
  let reviewState: ReviewState = "none";
  if (returned) reviewState = "returned_by_final";
  else if (reported <= 0) reviewState = "none";
  else if (accepted < reported) reviewState = "pending_check";
  else reviewState = "approved";

  /*
   * `planned > 0` нь ЗААВАЛ — backend-ийн `WorkItem::recalculate()`-тай ижил.
   *
   * Тоо хэмжээ нь бүртгэгдээгүй мөр дээр `accepted (0) >= planned (0)` үнэн
   * болох тул энэ хамгаалалтгүй бол ХИЙГДЭЭГҮЙ ажил «дууссан» гэж тоологдоно.
   * Нэг блокийн ~1,900 мөр ингэж худал дуусна.
   */
  let status: WorkStatus = "not_started";
  if (planned > 0 && accepted >= planned) status = "completed";
  else if (reported > 0) status = "in_progress";

  return { reviewState, status };
}

/**
 * Загварыг блокт буулгаж WorkItem үүсгэнэ.
 *
 * `simulateProgress=false` үед бүх ажил "эхлээгүй" төлөвтэй гарна — шинэ блок
 * үүсгэхэд яг ийм байх ёстой. Анхны demo блокт л явцыг дуурайлгана.
 */
function generateWorkItems(
  blockId: string,
  locations: Location[],
  workTypes: WorkType[],
  raw: RawWorkType[],
  startDate: string,
  simulateProgress: boolean,
  /** Явцын фронт — блок бүр өөр шатанд байхын тулд. Хоосон бол анхдагч. */
  progressFront: number = PROGRESS_FRONT,
): WorkItem[] {
  const byLevel = (lv: LocationLevel) => locations.filter((l) => l.level === lv);
  const today = new Date().toISOString().slice(0, 10);
  const out: WorkItem[] = [];

  for (const [i, wt] of workTypes.entries()) {
    const spec = raw[i];
    const targets =
      wt.level === "block"
        ? byLevel("block")
        : wt.level === "floor"
          ? byLevel("floor")
          : byLevel("unit");
    if (targets.length === 0) continue;

    const order = GROUP_ORDER[wt.groupName] ?? 5;

    /**
     * Шинэ блокийн ажил ХАРИУЦАГЧГҮЙ үүснэ.
     *
     * Backend-ийн `ApplyBlockDesign` нь `contractor_id = null` гэж тавьдаг;
     * оноолт нь тусдаа алхам (`/work-items/assign`). Mock энд автоматаар
     * оноовол тэр алхам байхгүй байгааг нуух тул анхны demo блокт л ононо.
     */
    const contractorId = simulateProgress ? (GROUP_CONTRACTOR[wt.groupName] ?? null) : null;

    /*
     * Хяналтын инженер нь ТӨСВӨӨС оногддог (`cpms:import-quantities`), загвар
     * буулгахаас биш. Тиймээс шинэ блокт хоосон — backend-ийн
     * `ApplyBlockDesign` ч `inspector_id` тавьдаггүй.
     */
    const inspectorId = simulateProgress ? (GROUP_INSPECTOR[wt.groupName] ?? null) : null;
    const inspector = MOCK_INSPECTORS.find((i) => i.id === inspectorId) ?? null;

    for (const loc of targets) {
      const id = `wi-${blockId}-${wt.id}-${loc.id}`;
      const r = rng(hash(id));
      const floorNo = Number(/-[fu]-(\d+)/.exec(loc.id)?.[1] ?? 0);

      // Барилга давалгаа маягаар урагшилдаг: доод давхрын угсралт бүрэн
      // дууссан байхад дээд давхрынх хийгдээгүй, дотор засал огт эхлээгүй.
      let ratio = 0;
      if (simulateProgress) {
        const position = order * 12 + floorNo;
        if (position <= progressFront - PROGRESS_BAND) ratio = 1;
        else if (position >= progressFront + PROGRESS_BAND) ratio = 0;
        else {
          const t = (progressFront + PROGRESS_BAND - position) / (2 * PROGRESS_BAND);
          ratio = Math.max(0, Math.min(1, t * (0.75 + r() * 0.5)));
        }
      }

      /*
       * Мөр бүр тоо хэмжээтэй — backend-ийн seeder-тэй ижил.
       *
       * `estimated: true` мөрүүдийн тоо нь хэмжилт биш, төсөвчний ойролцоо
       * тоо. Гэхдээ 0 үлдээвэл тэдгээрт гүйцэтгэл ОРУУЛАХ БОЛОМЖГҮЙ мухардмал
       * мөр болно — ойролцоо тоотой байх нь дээр.
       */
      const plannedQty = round(spec.plannedQty);

      /*
       * ШАЛГАЛТЫН ЦЭГ нь demo-д БҮРЭН БАТЛАГДСАН байна.
       *
       * Далд ажил (цахилгаан, сантехник, ХАС, гипсэн хана, угсралт)
       * батлагдаагүй бол түүний дараах БҮХ ажил хоригдоно. Demo нь
       * заслын шатанд явж байгаа төслийг харуулдаг тул далд ажил нь аль
       * хэдийн дууссан байх ёстой — эс бөгөөс demo өгөгдөл өөртэйгөө
       * зөрчилдөж, бараг бүх мөр «гүйцэтгэл оруулах боломжгүй» болно.
       */
      // ЗӨВХӨН demo блокт — шинэ блок ҮРГЭЛЖ 0%-ээс эхэлнэ.
      const holdPoint = simulateProgress && wt.isHoldPoint === true && plannedQty > 0;

      const reportedQty = holdPoint ? plannedQty : round(plannedQty * ratio);
      // Мэдээлсэн ажлын 2/3 нь бүрэн батлагдсан, үлдсэн нь хяналт хүлээж байна.
      const acceptedQty = holdPoint
        ? plannedQty
        : reportedQty <= 0
          ? 0
          : r() < 0.66
            ? reportedQty
            : round(reportedQty * (0.7 + r() * 0.25));
      const returned = !holdPoint && reportedQty > 0 && r() < 0.05;
      const { reviewState, status } = deriveState(plannedQty, reportedQty, acceptedQty, returned);

      const startOffset = order * 26 + floorNo * 11;
      const plannedStartDate = addDays(startDate, startOffset);
      const plannedEndDate = addDays(startDate, startOffset + 12 + Math.floor(r() * 10));
      const overdueDays =
        status !== "completed" && plannedEndDate < today
          ? Math.round((Date.parse(today) - Date.parse(plannedEndDate)) / 86400000)
          : 0;

      out.push({
        id,
        blockId,
        locationId: loc.id,
        workTypeId: wt.id,
        name: `${wt.name} — ${loc.name}`,
        unit: wt.unit,
        plannedQty,
        reportedQty,
        acceptedQty,
        /*
         * Demo-д ШАЛГАСАН нь баталсантай тэнцүү: эдгээр нь аль хэдийн
         * баталгаажсан ажлууд. Үүнгүйгээр «баталсан нь шалгаснаас их»
         * гэсэн боломжгүй төлөв үүсч, дараагийн шалгалт бүр татгалзана.
         */
        /*
         * Төсвийн нэгж үнэ — тохиролцооны үнэтэй харьцуулахад.
         *
         * Бодит төсөвт үнэ нь ажлын төрлөөс хамаарч 1,200₮-өөс 450,000₮
         * хооронд хэлбэлздэг. Mock-д тогтмол тоо тавибал «зөрүү» гэсэн
         * багана ямагт 0 гарч, тэр дэлгэц шалгагдахгүй.
         */
        budgetUnitPrice: 1000 + ((hash(wt.id) % 60) + 1) * 500,
        checkedQty: acceptedQty,
        inspectionStages: 2,
        /*
         * Дараагийн шат ба сан — backend-ийн `WorkItemResource`-тэй ижил.
         *
         * Demo-д шалгасан нь баталсантай тэнцүү тул хүлээгдэж буй хэсэг нь
         * ҮРГЭЛЖ 1-р шатад байна.
         */
        nextStage: reviewState === "pending_check" ? "site_check" : null,
        stagePool:
          reviewState === "pending_check" ? round(Math.max(reportedQty - acceptedQty, 0)) : 0,
        remainingQty: round(Math.max(plannedQty - acceptedQty, 0)),
        percentage: plannedQty > 0 ? Math.round((acceptedQty / plannedQty) * 100) : 0,
        plannedStartDate,
        plannedEndDate,
        /*
         * ҮНДСЭН огноо нь үүсгэх үед амлалттай ТЭНЦҮҮ — backend-ийн
         * `WorkItem::booted()`-тэй ижил. Сунгалт л тэднийг салгана.
         */
        baselineEndDate: plannedEndDate,
        baselineOverdueDays: overdueDays,
        extendedDays: 0,
        status,
        reviewState,
        overdueDays,
        location: { id: loc.id, path: loc.path, level: loc.level },
        workType: { id: wt.id, name: wt.name, groupName: wt.groupName },
        contractor: contractorId
          ? {
              id: contractorId,
              name: CONTRACTORS.find((c) => c.id === contractorId)!.name,
            }
          : null,
        inspector: inspector
          ? { id: inspector.id, name: inspector.name, position: inspector.position }
          : null,
      });
    }
  }
  return out;
}

/** Байршлын мод — includeDescendants шүүлтэд ашиглана. */
function rebuildDescendants(locations: Location[]): Map<string, Set<string>> {
  const children = new Map<string, string[]>();
  for (const l of locations) {
    if (!l.parentId) continue;
    children.set(l.parentId, [...(children.get(l.parentId) ?? []), l.id]);
  }
  const descendants = new Map<string, Set<string>>();
  const collect = (id: string): Set<string> => {
    const cached = descendants.get(id);
    if (cached) return cached;
    const set = new Set<string>([id]);
    for (const c of children.get(id) ?? []) for (const d of collect(c)) set.add(d);
    descendants.set(id, set);
    return set;
  };
  for (const l of locations) collect(l.id);
  return descendants;
}

/** Загварт хэдэн WorkItem үүсэхийг урьдчилж бодно — дэлгэц дээр харуулна. */
function countItems(spec: DesignSpec, raw: RawWorkType[]): number {
  // Байршлын тоо нь `buildLocations`-тэй ЯГ таарах ёстой: зоорь, давхрууд,
  // техникийн давхар; айлууд дээр нь техникийн давхрын дөрвөн зай.
  const floors = spec.floors + 2; // + зоорь + техникийн давхар
  // Айлгүй барилгад техникийн давхрын зайнууд ч үүсэхгүй.
  const units =
    spec.unitsPerFloor > 0
      ? spec.floors * spec.unitsPerFloor + TECHNICAL_SPACES.length
      : 0;
  return raw.reduce((sum, w) => {
    if (spec.excludeLevels?.includes(w.level as LocationLevel)) return sum;
    if (w.level === "block") return sum + 1;
    if (w.level === "floor") return sum + floors;
    return sum + units;
  }, 0);
}

function build(): MockDb {
  const raw = rawWorkTypes as RawWorkType[];

  const groupNames = [...new Set(raw.map((w) => w.group))];
  const groups: WorkTypeGroup[] = groupNames.map((name, i) => ({
    id: `wtg-${i + 1}`,
    name,
    sequenceNumber: i + 1,
  }));
  const groupId = new Map(groups.map((g) => [g.name, g.id]));

  const workTypes: WorkType[] = raw.map((w) => ({
    id: `wt-${w.no}`,
    groupId: groupId.get(w.group)!,
    groupName: w.group,
    name: w.name,
    code: w.code ?? null,
    codePart: w.codePart ?? null,
    unit: w.unit,
    level: w.level as LocationLevel,
    isHoldPoint: w.holdPoint === true,
  }));

  const designs: BlockDesign[] = DESIGN_SPECS.map((s) => ({
    id: s.id,
    name: s.name,
    purpose: s.purpose,
    floors: s.floors,
    unitsPerFloor: s.unitsPerFloor,
    workTypeCount: raw.filter((w) => !s.excludeLevels?.includes(w.level as LocationLevel)).length,
    estimatedItems: countItems(s, raw),
    missingQuantities: raw.filter(
      (w) => w.estimated && !s.excludeLevels?.includes(w.level as LocationLevel),
    ).length,
  }));

  // Анхны demo блок — Хавсралт-2-ын 16 давхрын загвараар, явц дуурайлгасан.
  const seedSpec = DESIGN_SPECS[0];
  const seedName = "А блок — 16 давхар орон сууц";
  const locations = buildLocations(
    SEED_BLOCK_ID,
    seedName,
    seedSpec.floors,
    seedSpec.unitsPerFloor,
  );
  const workItems = generateWorkItems(
    SEED_BLOCK_ID,
    locations,
    workTypes,
    raw,
    PROJECT_START,
    true,
  );

  const block: Block = {
    id: SEED_BLOCK_ID,
    projectId: PROJECT_ID,
    buildingNo: "18",
    name: seedName,
    purpose: seedSpec.purpose,
    floors: seedSpec.floors,
    unitCount: seedSpec.floors * seedSpec.unitsPerFloor,
    designId: seedSpec.id,
    status: "in_progress",
  };

  const blocks: Block[] = [block];
  const allLocations = [...locations];
  const allItems = [...workItems];

  for (const extra of EXTRA_BLOCKS) {
    const spec = DESIGN_SPECS.find((d) => d.id === extra.designId)!;
    const locs = buildLocations(extra.id, extra.name, spec.floors, spec.unitsPerFloor);
    const items = generateWorkItems(
      extra.id,
      locs,
      workTypes,
      raw,
      PROJECT_START,
      true,
      extra.front,
    );

    blocks.push({
      id: extra.id,
      projectId: PROJECT_ID,
      buildingNo: extra.buildingNo,
      name: extra.name,
      purpose: spec.purpose,
      floors: spec.floors,
      unitCount: spec.floors * spec.unitsPerFloor,
      designId: spec.id,
      status: "in_progress",
    });
    allLocations.push(...locs);
    allItems.push(...items);
  }

  return {
    blocks,
    designs,
    locations: allLocations,
    groups,
    workTypes,
    workItems: allItems,
    contractors: CONTRACTORS,
    attendance: [],
    jobs: new Map(),
    byId: new Map(allItems.map((w) => [w.id, w])),
    descendants: rebuildDescendants(allLocations),
  };
}

export function getDb(): MockDb {
  if (!db) db = build();
  return db;
}

export const MOCK_IDS = { projectId: PROJECT_ID, blockId: SEED_BLOCK_ID };

// ---------------------------------------------------------------------------
// Блок үүсгэх + загвар буулгах
// ---------------------------------------------------------------------------
export interface CreateBlockInput {
  projectId?: string;
  name: string;
  buildingNo: string;
  startDate: string;
  /** Давхрын хугацаа — давхар тутамд ногдох ажлын өдөр. Хоосон бол 5. */
  taktDays?: number;
  /** Хоосон бол загваргүй блок — доорх хэмжээг гараас авна. */
  designId?: string;
  purpose?: string;
  floors?: number;
  unitsPerFloor?: number;
}

/**
 * Блок үүсгэнэ. Загвар нь ЗААВАЛ БИШ.
 *
 * Загваргүй бол давхар/айлын тоог гараас авч, байршлыг ТЭР ДОР НЬ үүсгэнэ —
 * backend-тэй ижил. Ажил үүсэхгүй тул блок нь хоосон боловч ажил нэмэх газартай
 * болно.
 */
export function createBlock(input: CreateBlockInput): Block | null {
  const store = getDb();
  const spec = input.designId ? DESIGN_SPECS.find((d) => d.id === input.designId) : null;

  // Загвар заасан ч олдохгүй бол алдаа — дуугүй өнгөрөх ёсгүй.
  if (input.designId && !spec) return null;

  const floors = spec?.floors ?? input.floors ?? 0;
  const unitsPerFloor = spec?.unitsPerFloor ?? input.unitsPerFloor ?? 0;

  if (!spec && floors <= 0) return null;

  const block: Block = {
    id: mockId("blk"),
    projectId: input.projectId ?? PROJECT_ID,
    buildingNo: input.buildingNo,
    name: input.name,
    purpose: spec?.purpose ?? input.purpose ?? "—",
    floors,
    unitCount: floors * unitsPerFloor,
    designId: spec?.id,
    startDate: input.startDate,
    taktDays: input.taktDays ?? 5,
    status: "not_started",
  };
  store.blocks.push(block);

  // Загваргүй блокт байршил тэр дор нь үүснэ.
  if (!spec) {
    const locations = buildLocations(block.id, block.name, floors, unitsPerFloor);
    store.locations.push(...locations);
    store.descendants = rebuildDescendants(store.locations);
  }

  return block;
}

/**
 * Загварыг блокт буулгах ажлыг эхлүүлнэ.
 *
 * Жинхэнэ backend дээр 3,000+ мөр үүсгэх нь удаан тул синхрон биш байх ёстой.
 * Mock мөн адил ажилладаг: `jobId` буцаагаад, `GET /jobs/:id` дуудагдах бүрд
 * хэсэгчлэн үүсгэнэ. Ингэснээр дэлгэцийн poll хийх зам нь жинхэнээр шалгагдана.
 */
export function startApplyJob(blockId: string, startDate: string, designId?: string): Job | null {
  const store = getDb();
  const block = store.blocks.find((b) => b.id === blockId);

  // Загварыг ЗАМААС авна — блокоос биш. Загваргүй блокт дараа нь загвар
  // буулгах үед блок дээр `designId` байхгүй байдаг (backend-тэй ижил).
  const spec = DESIGN_SPECS.find((d) => d.id === (designId ?? block?.designId));
  if (!block || !spec) return null;

  const raw = rawWorkTypes as RawWorkType[];
  const job: Job = {
    id: mockId("job"),
    status: "running",
    progress: 0,
    total: countItems(spec, raw),
    result: { blockId },
  };
  store.jobs.set(job.id, job);

  // Байршил АЛЬ ХЭДИЙН байвал дахин үүсгэхгүй — загваргүй блок үүсгээд дараа
  // нь загвар буулгахад давхар/айл хоёр дахин үүсэх нь бүх тоог хоёр дахин
  // болгоно.
  let locations = store.locations.filter((l) => l.blockId === blockId);

  if (locations.length === 0) {
    locations = buildLocations(blockId, block.name, spec.floors, spec.unitsPerFloor);
    store.locations.push(...locations);
    store.descendants = rebuildDescendants(store.locations);
    block.designId = spec.id;
    block.floors = spec.floors;
    block.unitCount = spec.floors * spec.unitsPerFloor;
  } else {
    // Загваргүй үүссэн блокт загвар холбогдоно.
    block.designId ??= spec.id;
  }

  const allowed = store.workTypes.filter((w) => !spec.excludeLevels?.includes(w.level));
  const allowedRaw = raw.filter((w) => !spec.excludeLevels?.includes(w.level as LocationLevel));
  pendingWork.set(job.id, {
    blockId,
    locations,
    workTypes: allowed,
    raw: allowedRaw,
    startDate,
    generated: false,
  });

  return job;
}

interface PendingWork {
  blockId: string;
  locations: Location[];
  workTypes: WorkType[];
  raw: RawWorkType[];
  startDate: string;
  generated: boolean;
}
const pendingWork = new Map<string, PendingWork>();

/** Job-ийн төлөвийг ахиулна — дуудагдах бүрд 40% урагшилна. */
export function pollJob(jobId: string): Job | null {
  const store = getDb();
  const job = store.jobs.get(jobId);
  if (!job) return null;
  if (job.status === "completed") return job;

  job.progress = Math.min(job.total, job.progress + Math.ceil(job.total * 0.4));

  if (job.progress >= job.total) {
    const work = pendingWork.get(jobId);
    if (work && !work.generated) {
      const items = generateWorkItems(
        work.blockId,
        work.locations,
        work.workTypes,
        work.raw,
        work.startDate,
        false,
      );
      store.workItems.push(...items);
      for (const w of items) store.byId.set(w.id, w);
      work.generated = true;
      job.total = items.length;
      job.progress = items.length;
    }
    job.status = "completed";
  }
  return job;
}

// ---------------------------------------------------------------------------
// Явц ба шалгалт — WorkItem-ийн seed-ээс шаардсан үед үүснэ
// ---------------------------------------------------------------------------
export function progressFor(item: WorkItem): ProgressEntry[] {
  if (item.reportedQty <= 0) return [];
  const r = rng(hash(`${item.id}:progress`));
  const count = 1 + Math.floor(r() * 4);

  const weights = Array.from({ length: count }, () => 0.5 + r());
  const sum = weights.reduce((a, b) => a + b, 0);

  const start = Date.parse(`${item.plannedStartDate}T00:00:00Z`);
  const entries: ProgressEntry[] = weights
    .map((w, i) => ({
      id: `pe-${item.id}-${i}`,
      workItemId: item.id,
      completedQty: round((item.reportedQty * w) / sum),
      recordedAt: new Date(start + (i + 1) * 3 * 86400000).toISOString(),
      workersCount: 3 + Math.floor(r() * 9),
      remarks: i === 0 ? "Ажил эхэллээ" : undefined,
      reportedBy: {
        id: "usr-site-1",
        name: "Б.Тамир",
        role: "Талбайн инженер",
      },
      photos: [],
      photoCount: 0,
    }))
    .reverse(); // шинэ → хуучин

  /*
   * Зураг — нотолгоо нь энэ системийн гол утга учраас mock-д ЗААВАЛ байна.
   *
   * Урьд нь хоосон байсан тул явцын түүхийн мөр бүр «Зураггүй» гэж гарч,
   * гүйцэтгэлийг зургаар нотлох урсгал огт харагддаггүй байв.
   *
   * Файлыг прокси өөрөө өгнө (`app/api/cpms/[...path]`) — mock нь JSON-оос
   * өөр юм буцаадаггүй тул зөвхөн БҮРТГЭЛийг нь энд үүсгэнэ.
   */
  for (const entry of entries) {
    const pr = rng(hash(`${entry.id}:photos`));
    const count = 1 + Math.floor(pr() * 3);
    entry.photos = Array.from({ length: count }, (_, j): Photo => {
      const type = (["before", "progress", "after"] as const)[j % 3];

      return {
        id: `ph-${entry.id}-${j}`,
        workItemId: item.id,
        progressEntryId: entry.id,
        type,
        // Backend-ийн хэлбэртэй ИЖИЛ харьцангуй зам — `photoUrl()` нь үүн дээр
        // проксигийн угтвар нэмнэ.
        url: `/photos/ph-${entry.id}-${j}/file`,
        takenAt: entry.recordedAt,
        uploadedAt: entry.recordedAt,
        uploadedBy: entry.reportedBy.name,
        // Шалгалт хийгдсэн ажлын зураг түгжигдэнэ — устгах боломжгүй.
        locked: item.acceptedQty > 0,
      };
    });
    entry.photoCount = entry.photos.length;
  }

  return entries;
}

const RETURNED: ReviewState[] = ["returned_by_site", "returned_by_final"];

export function inspectionsFor(item: WorkItem): Inspection[] {
  if (item.acceptedQty <= 0 && !RETURNED.includes(item.reviewState)) return [];
  const r = rng(hash(`${item.id}:inspection`));
  const rejectedQty = round(item.reportedQty - item.acceptedQty);
  const out: Inspection[] = [];

  const base = Date.parse(`${item.plannedStartDate}T00:00:00Z`) + 20 * 86400000;
  const stages = ["site_check", "final_approval"] as const;

  for (const [i, stage] of stages.entries()) {
    if (i === 1 && r() < 0.4) break; // хяналтын инженер хараахан батлаагүй
    const isReturned = RETURNED.includes(item.reviewState) && i === stages.length - 1;
    out.push({
      id: `insp-${item.id}-${stage}`,
      workItemId: item.id,
      stage,
      result: isReturned ? "rejected" : rejectedQty > 0.01 ? "partial" : "accepted",
      acceptedQty: isReturned ? 0 : item.acceptedQty,
      rejectedQty: isReturned ? item.reportedQty : rejectedQty,
      reason: isReturned ? "Гадаргуугийн тэгш байдал зөрсөн — дахин хийх" : undefined,
      inspectedAt: new Date(base + i * 2 * 86400000).toISOString(),
      stageLabel:
        stage === "site_check" ? "Талбайн инженер шалгасан" : "Хяналтын инженер баталсан",
      /*
       * Хоёр шатыг ӨӨР хүн хийнэ — backend нь нэг хүнийг хоёуланд нь
       * оруулахыг 403-аар хориглодог. Mock-д нэг нэр тавибал дэлгэц тэр
       * хоригийг харгалзахгүй бүтээгдэнэ.
       */
      inspector:
        stage === "site_check"
          ? { id: "usr-site-1", name: "С.Ганзориг (талбайн инженер)" }
          : { id: "usr-insp-1", name: "Ц.Хулан (хяналтын инженер)" },
    });
  }
  return out.reverse();
}
