export const title = "蟲都正常時 - 一格從未處理到巢達成";

const claimWords = {
  proposed: "主張已提出，等守衛",
  review: "守衛查證中",
  disputed: "有爭議，等決定",
  decision: "裁決中",
};

export function state(v) {
  if (v.status === "achieved") return "巢：達成";
  if (v.status === "dead") return "巢：死亡";
  const cell = v.cell.c1;
  const claim = v.claim.c1;
  if (claimWords[claim]) return claimWords[claim];
  if (cell === "open") return "格子未處理";
  if (cell === "held") return claim === "none" ? "採集在讀" : "主張已定案，格子還在讀";
  return "都有定案，等蜂后宣告";
}

const words = {
  Hatch: "蜂后孵一隻並指派",
  TakeCell: "採集領下一格",
  File: "採集提出主張",
  Conclude: "採集對格子下結論",
  TakeClaim: "守衛領下一筆",
  Verdict: "守衛下結論",
  TakeDispute: "決定兵種領下一筆",
  Decide: "決定兵種裁決",
  LastWords: "蟲交遺言",
  UnitStep: "蟲寫入",
  Reap: "蜂后收屍",
  Achieve: "蜂后宣告達成",
  Die: "蜂后宣告死亡",
  Takeover: "新蜂后接手",
};

export function step(action) {
  return words[action.split("(")[0]] ?? null;
}

export const rules = {
  R1: "一樣東西同時只有一隻活著的蟲佔用",
  R2: "一隻蟲同時只佔一樣東西",
  R4: "花的卵不超過這一代的卵數",
  R5: "沒做完不能宣告達成",
  R7: "主張不由作者同一家查證",
  R8: "沒經過守衛、或有爭議沒裁決，不算確認",
  R12: "死掉的蟲不留佔用",
  TypeOK: "每個欄位的值都合法",
};
