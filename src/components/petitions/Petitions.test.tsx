import React, { useContext, useMemo, useState } from "react";
import { screen, fireEvent, waitFor, act } from "@testing-library/react";
import { render } from "../../test-utils";
import Petitions from "./Petitions";
import { InfoClass, ServerChainNameEnum, ValueTransferClass, ValueTransferKindEnum } from "../appstate";
import { ContextApp } from "../../context/ContextAppState";
import { _clearZnsNamesForTests } from "../../utils/useZnsNames";

jest.mock("../../electronBridge");
const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({ ...jest.requireActual("react-router-dom"), useNavigate: () => mockNavigate }));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { ipcRenderer } = require("../../electronBridge");

const UA = "utest1mine";
const ID = "ab".repeat(32);
const petition = {
  v: 1,
  network: "test",
  title: "Trees",
  text: "Plant.",
  creator: "alice",
  collect: UA,
  opens: 1,
  closes: 500,
};
let answers: Record<string, unknown>;
let handled: { channel: string; args: any }[];

const show = async (overrides: Record<string, unknown> = {}) => {
  const info = new InfoClass();
  info.latestBlock = 100;
  const setSendTo = jest.fn();
  render(<Petitions />, {
    contextOverrides: {
      currentWallet: { id: 7, alias: "Demo", chain_name: ServerChainNameEnum.testChainName },
      addressesUnified: [{ encoded_address: UA }],
      info,
      setSendTo,
      ...overrides,
    } as any,
  });
  await act(async () => {
    await Promise.resolve();
  });
  return { setSendTo };
};
const calls = (channel: string) => handled.filter((h) => h.channel === channel).map((h) => h.args);
const kept = [{ id: ID, petition, author: "by-alice", signatures: [] }];

beforeEach(() => {
  _clearZnsNamesForTests();
  mockNavigate.mockReset();
  handled = [];
  answers = {
    loadSettings: {},
    "zns:names": { ok: true, names: [{ name: "alice", address: UA, expiresAt: "0" }] },
    "petition:create": { ok: true, id: ID, petition, author: "by-alice" },
    "petition:tally": { ok: true, author: true, valid: [], rejected: [] },
    "petition:sign": { ok: true, to: "utest1creator", memo: "ZNP1:sign:x", height: 100 },
    "petition:save": { ok: true, filePath: "C:\\list.json" },
  };
  ipcRenderer.invoke.mockReset();
  ipcRenderer.invoke.mockImplementation(async (channel: string, args: unknown) => {
    handled.push({ channel, args });
    if (channel === "petition:store")
      return { ok: true, fingerprint: "w7", records: (answers.loadSettings as any)?.petitions ?? [] };
    return answers[channel];
  });
});

describe("Petitions", () => {
  it("creates a petition under the wallet's name and keeps it", async () => {
    await show();
    fireEvent.click(screen.getByText("New petition"));
    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Trees" } });
    fireEvent.change(screen.getByLabelText("Text"), { target: { value: "Plant." } });
    fireEvent.click(screen.getByText("Create"));
    expect(await screen.findByText("Remove from this wallet")).toBeInTheDocument();
    expect(calls("petition:create")).toEqual([
      { network: "test", title: "Trees", text: "Plant.", creator: "alice", days: 3 },
    ]);
    expect(calls("petition:store").filter((a) => a.value)).toEqual([{ chain: "test", fingerprint: "w7", value: kept }]);
  });

  it("sends the signature as the memo of a payment of nothing", async () => {
    answers.loadSettings = { petitions: kept };
    const { setSendTo } = await show();
    fireEvent.click(screen.getByText("Trees"));
    fireEvent.click(await screen.findByText("Sign and continue to sending"));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/send"));
    expect(setSendTo.mock.calls[0][0]).toMatchObject({
      address: "utest1creator",
      amount: 0,
      memoString: "ZNP1:sign:x",
    });
  });

  it("counts mined petition memos only, and shows why one is not counted", async () => {
    answers.loadSettings = { petitions: kept };
    answers["petition:tally"] = {
      ok: true,
      author: true,
      valid: [{ name: "alice", height: 99, sig: "s" }],
      rejected: [{ name: "mallory", height: 99, reason: "the signature is not by the holder of the name" }],
    };
    const vt = (memo: string, confirmations: number, type = ValueTransferKindEnum.received) => ({
      type,
      confirmations,
      memos: [memo],
      txid: "t",
      blockheight: 99,
    });
    await show({
      valueTransfers: [vt("ZNP1:a", 1), vt("ZNP1:b", 0), vt("hello", 5), vt("ZNP1:c", 3, ValueTransferKindEnum.sent)],
    });
    fireEvent.click(screen.getByText("Trees"));
    expect(await screen.findByText("Valid signatures: 1")).toBeInTheDocument();
    expect(screen.getByText("The signature was not made by the holder of this name.")).toBeInTheDocument();
    expect(calls("petition:tally")[0].received).toEqual([{ memos: ["ZNP1:a"], txid: "t", mined: 99 }]);
    // The only name here has signed already.
    expect(screen.getByText("Every name of this wallet has signed.")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Save the signed list"));
    expect(await screen.findByText("Saved: C:\\list.json")).toBeInTheDocument();
    expect(calls("petition:save")[0].list).toMatchObject({ author: "by-alice", signatures: [{ name: "alice" }] });
  });

  it("marks a confirmed author and tells roughly when the petition closes", async () => {
    answers.loadSettings = { petitions: kept };
    jest.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-19T10:00:00Z"));
    await show();
    fireEvent.click(screen.getByText("Trees"));
    expect(await screen.findByText("Confirmed")).toBeInTheDocument();
    // 400 blocks of 25 seconds are 2 hours 47 minutes.
    const closing = new Intl.DateTimeFormat("en", { hour: "2-digit", minute: "2-digit" });
    const time = closing.format(new Date("2026-12-19T12:46:40Z")).replace(/\s/g, ".");
    expect(screen.getByText(new RegExp(`^Block 500, about .*${time}`))).toBeInTheDocument();
    (Date.now as jest.Mock).mockRestore();
  });

  it("warns about an author who did not sign, and offers no signing", async () => {
    answers.loadSettings = { petitions: [{ id: ID, petition, signatures: [] }] };
    answers["petition:tally"] = { ok: true, author: false, valid: [], rejected: [] };
    await show();
    fireEvent.click(screen.getByText("Trees"));
    expect(await screen.findByText(/Nothing proves that the holder of this name wrote/)).toBeInTheDocument();
    expect(screen.queryByText("Confirmed")).not.toBeInTheDocument();
    expect(screen.queryByText("Sign and continue to sending")).not.toBeInTheDocument();
  });

  it("adds the signatures of a newer file to the ones it has", async () => {
    answers.loadSettings = { petitions: [{ id: ID, petition, signatures: [{ name: "a", height: 1, sig: "1" }] }] };
    answers["petition:read"] = {
      ok: true,
      id: ID,
      petition,
      author: "",
      signatures: [
        { name: "a", height: 1, sig: "1" },
        { name: "b", height: 2, sig: "2" },
        { name: "copy", height: 1, sig: "1" },
      ],
    };
    await show();
    const file = { text: async () => "{}" };
    fireEvent.change(screen.getByTestId("petition-file"), { target: { files: [file] } });
    await screen.findByText("Plant.");
    expect(
      calls("petition:store")
        .filter((a) => a.value)[0]
        .value[0].signatures.map((s: { name: string }) => s.name),
    ).toEqual(["a", "b", "copy"]);
  });

  it("keeps the author's signature when a newer file lacks it", async () => {
    answers.loadSettings = { petitions: kept };
    answers["petition:read"] = { ok: true, id: ID, petition, author: "", signatures: [] };
    await show();
    fireEvent.change(screen.getByTestId("petition-file"), { target: { files: [{ text: async () => "{}" }] } });
    await screen.findByText("Plant.");
    expect(calls("petition:store").filter((a) => a.value)[0].value[0].author).toBe("by-alice");
  });

  it("refuses a bad file and a petition of the other network", async () => {
    await show();
    const pick = () =>
      fireEvent.change(screen.getByTestId("petition-file"), { target: { files: [{ text: async () => "x" }] } });
    answers["petition:read"] = { ok: false, reason: "This is not a petition file." };
    pick();
    expect(await screen.findByText("This is not a petition file.")).toBeInTheDocument();
    answers["petition:read"] = { ok: true, id: ID, petition: { ...petition, network: "main" }, signatures: [] };
    pick();
    expect(await screen.findByText("This petition belongs to another network.")).toBeInTheDocument();
    expect(calls("petition:store").filter((a) => a.value)).toEqual([]);
  });

  const memo = (text: string, type: ValueTransferKindEnum, confirmations = 0, blockheight = 0) =>
    ({
      type,
      confirmations,
      blockheight,
      memos: [text],
      txid: "t",
      status: "mempool",
    }) as unknown as ValueTransferClass;

  it("does not offer a name whose signature is on its way", async () => {
    answers.loadSettings = { petitions: kept };
    await show({ valueTransfers: [memo(`ZNP1:sign:${ID}:alice:90:x`, ValueTransferKindEnum.sent)] });
    fireEvent.click(screen.getByText("Trees"));
    expect(await screen.findByText(/Signature sent: alice.zec/)).toBeInTheDocument();
    expect(screen.queryByText("Sign and continue to sending")).not.toBeInTheDocument();
  });

  it("says when a signature is delivered, and only speaks of names this wallet holds", async () => {
    answers.loadSettings = { petitions: kept };
    await show({
      valueTransfers: [
        memo(`ZNP1:sign:${ID}:alice:90:x`, ValueTransferKindEnum.sent, 5, 91),
        memo(`ZNP1:sign:${ID}:amsterdam:90:x`, ValueTransferKindEnum.sent, 5, 91),
      ],
    });
    fireEvent.click(screen.getByText("Trees"));
    expect(await screen.findByText(/Signature delivered: alice.zec\. /)).toBeInTheDocument();
    expect(screen.queryByText(/amsterdam/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Signature sent/)).not.toBeInTheDocument();
    expect(screen.queryByText("Sign and continue to sending")).not.toBeInTheDocument();
  });

  it("lets a name sign that only others wrote about, or whose signature came too late", async () => {
    answers.loadSettings = { petitions: kept };
    await show({
      valueTransfers: [
        memo(`ZNP1:sign:${ID}:alice:90:x`, ValueTransferKindEnum.received, 1, 91),
        memo(`ZNP1:sign:${ID}:alice:90:x`, ValueTransferKindEnum.sent, 5, 191),
        memo(`ZNP1:sign:${"cd".repeat(32)}:alice:90:x`, ValueTransferKindEnum.sent, 5, 91),
      ],
    });
    fireEvent.click(screen.getByText("Trees"));
    expect(await screen.findByText("Sign and continue to sending")).toBeInTheDocument();
    expect(screen.queryByText(/Signature sent/)).not.toBeInTheDocument();
  });

  it("tells a wallet without names to get one, even when others have signed", async () => {
    answers["zns:names"] = { ok: true, names: [{ name: "bob", address: "utest1other", expiresAt: "0" }] };
    answers["petition:tally"] = { ok: true, author: true, valid: [{ name: "bob", height: 9, sig: "s" }], rejected: [] };
    answers.loadSettings = { petitions: [{ id: ID, petition, signatures: [{ name: "bob", height: 9, sig: "s" }] }] };
    await show();
    fireEvent.click(screen.getByText("Trees"));
    expect(await screen.findByText(/You need a Zcash name for this/)).toBeInTheDocument();
    expect(screen.queryByText("Every name of this wallet has signed.")).not.toBeInTheDocument();
  });

  it("keeps the newest count when an older check answers later", async () => {
    answers.loadSettings = { petitions: kept };
    const waiting: ((answer: unknown) => void)[] = [];
    ipcRenderer.invoke.mockImplementation((channel: string) =>
      channel === "petition:tally"
        ? new Promise((resolve) => waiting.push(resolve))
        : Promise.resolve(
            channel === "petition:store" ? { ok: true, fingerprint: "w7", records: kept } : answers[channel],
          ),
    );
    const Arriving: React.FC = () => {
      const app = useContext(ContextApp);
      const [valueTransfers, setValueTransfers] = useState<ValueTransferClass[]>([]);
      const value = useMemo(() => ({ ...app, valueTransfers }), [app, valueTransfers]);
      const arrive = () => setValueTransfers([memo("ZNP1:new", ValueTransferKindEnum.received, 1, 99)]);
      return (
        <ContextApp.Provider value={value}>
          <button onClick={arrive}>a memo arrives</button>
          <Petitions />
        </ContextApp.Provider>
      );
    };
    const info = new InfoClass();
    info.latestBlock = 100;
    const currentWallet = { id: 7, alias: "Demo", chain_name: ServerChainNameEnum.testChainName };
    const contextOverrides = { currentWallet, addressesUnified: [{ encoded_address: UA }], info } as any;
    render(<Arriving />, { contextOverrides });
    fireEvent.click(await screen.findByText("Trees"));
    await waitFor(() => expect(waiting).toHaveLength(1));
    // No count before the first answer.
    expect(screen.getByText("Checking the signatures…")).toBeInTheDocument();
    expect(screen.queryByText(/Valid signatures/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("a memo arrives"));
    await waitFor(() => expect(waiting).toHaveLength(2));
    const count = (n: number) => ({
      ok: true,
      author: true,
      valid: Array.from({ length: n }, (_, i) => ({ name: `n${i}`, height: 9, sig: "s" })),
      rejected: [],
    });
    await act(async () => waiting[1](count(2)));
    await act(async () => waiting[0](count(1)));
    expect(screen.getByText("Valid signatures: 2")).toBeInTheDocument();
  });

  it("tells counted, waiting and arriving signatures apart, and where each arrival block comes from", async () => {
    answers.loadSettings = { petitions: kept };
    answers["petition:tally"] = {
      ok: true,
      author: true,
      valid: [
        { name: "alice", height: 90, sig: "s", mined: 91, source: "wallet", address: UA },
        { name: "bob", height: 92, sig: "s", mined: 93, source: "file", address: "utest1b" },
        { name: "carol", height: 94, sig: "s", source: "file", address: "utest1c" },
      ],
      rejected: [],
      pending: [{ name: "dana", height: 99, reason: "the name registry has not reached this height yet" }],
      registryTip: 97,
    };
    const arriving = {
      type: ValueTransferKindEnum.received,
      confirmations: 0,
      memos: [`ZNP1:sign:${ID}:erlan:99:x`],
      txid: "u",
      blockheight: 0,
    };
    const otherPetition = { ...arriving, memos: [`ZNP1:sign:${"cd".repeat(32)}:fatima:99:x`] };
    await show({ valueTransfers: [arriving, otherPetition] });
    fireEvent.click(screen.getByText("Trees"));
    expect(await screen.findByText("Valid signatures: 3")).toBeInTheDocument();
    expect(screen.getByText("Signed at block 90 · Arrived in block 91: seen by this wallet")).toBeInTheDocument();
    expect(
      screen.getByText("Signed at block 92 · From the file: arrived in block 93, as its author reports"),
    ).toBeInTheDocument();
    expect(screen.getByText("Signed at block 94 · From the file, without the block it arrived in")).toBeInTheDocument();
    expect(screen.getByText("Waiting for the name registry: 1")).toBeInTheDocument();
    expect(screen.getByText(/The registry has indexed up to block 97\./)).toBeInTheDocument();
    expect(screen.getByText("On the way, not in a block yet: 1. They are checked once they are.")).toBeInTheDocument();
    // A memo that is not in a block is counted as on the way, never sent to be checked.
    expect(calls("petition:tally")[0].received).toEqual([]);
  });

  it("names the reasons a signature cannot be made now", async () => {
    answers.loadSettings = { petitions: kept };
    answers["zns:names"] = {
      ok: true,
      names: [
        { name: "alice", address: UA, expiresAt: "0" },
        { name: "bob", address: UA, expiresAt: "0" },
      ],
    };
    answers["petition:tally"] = {
      ok: true,
      author: true,
      valid: [{ name: "alice", height: 9, sig: "s" }],
      rejected: [],
    };
    answers["petition:sign"] = {
      ok: false,
      reason: "The wallet's server is behind the chain. Choose another server, then sign.",
    };
    await show();
    fireEvent.click(screen.getByText("Trees"));
    fireEvent.click(await screen.findByText("Sign and continue to sending"));
    expect(await screen.findByText(/This wallet's server is behind the chain/)).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("closes: no signing after the last block", async () => {
    answers.loadSettings = { petitions: [{ id: ID, petition: { ...petition, closes: 50 }, signatures: [] }] };
    await show();
    fireEvent.click(screen.getByText("Trees"));
    expect(await screen.findByText("Closed")).toBeInTheDocument();
    expect(screen.queryByText("Sign and continue to sending")).not.toBeInTheDocument();
  });
});

it("does not present a count, a signing button or a list export before the author is confirmed", async () => {
  answers.loadSettings = { petitions: kept };
  answers["petition:tally"] = {
    ok: true,
    author: false,
    authorState: "pending",
    valid: [{ name: "alice" }],
    rejected: [],
    registryTip: 99,
  };
  await show();
  fireEvent.click(screen.getByText("Trees"));
  await screen.findByText(/Waiting for the opening block/);
  expect(screen.queryByText(/Valid signatures/)).toBeNull();
  expect(screen.queryByText(/Sign and continue/)).toBeNull();
  expect(screen.getByText("Save the signed list").closest("button")).toBeDisabled();
});

it("does not create petitions with mainnet wallets", async () => {
  await show({ currentWallet: { id: 8, chain_name: ServerChainNameEnum.mainChainName } });
  expect(screen.queryByText("New petition")).toBeNull();
});
