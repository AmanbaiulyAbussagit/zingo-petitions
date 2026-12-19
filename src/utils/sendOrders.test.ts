import { ToAddrClass } from "../components/appstate";
import { withIncoming } from "./sendOrders";

const to = (memo: string, amount = 0, address = "utest1mint") =>
  Object.assign(new ToAddrClass(), { to: address, amount, memo });
const memos = (rows: ToAddrClass[]) => rows.map((row) => row.memo);

describe("withIncoming", () => {
  it("adds to what waits, and drops the empty row", () => {
    const rows = withIncoming([new ToAddrClass(), to("coffee", 1)], [to("tea", 2)]);
    expect(memos(rows)).toEqual(["coffee", "tea"]);
  });

  it("does not order a name twice: the new price replaces the old one", () => {
    const rows = withIncoming([to("ZNS:claim:1y:alice:utest1me", 0.03)], [to("ZNS:claim:1y:alice:utest1me", 0.02)]);
    expect(rows.map((row) => row.amount)).toEqual([0.02]);
  });

  it("does not send two signatures of one name under one petition", () => {
    const waiting = [to("ZNP1:sign:id1:alice:100:old"), to("ZNP1:sign:id1:bob:100:x"), to("ZNP1:sign:id2:alice:100:y")];
    const rows = withIncoming(waiting, [to("ZNP1:sign:id1:alice:105:new")]);
    expect(memos(rows)).toEqual([
      "ZNP1:sign:id1:bob:100:x",
      "ZNP1:sign:id2:alice:100:y",
      "ZNP1:sign:id1:alice:105:new",
    ]);
  });

  it("keeps two names, and equal memos that are not orders", () => {
    const rows = withIncoming(
      [to("ZNS:claim:1y:alice:u"), to("thanks"), to("")],
      [to("ZNS:claim:1y:bob:u"), to("thanks")],
    );
    expect(memos(rows)).toEqual(["ZNS:claim:1y:alice:u", "thanks", "", "ZNS:claim:1y:bob:u", "thanks"]);
  });
});
