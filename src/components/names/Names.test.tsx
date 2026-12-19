import React from "react";
import { screen, fireEvent, waitFor, act } from "@testing-library/react";
import { render } from "../../test-utils";
import Names from "./Names";
import { priceInZec, waitingClaims } from "./claims";
import {
  InfoClass,
  ServerChainNameEnum,
  ValueTransferClass,
  ValueTransferKindEnum,
  ValueTransferStatusEnum,
} from "../appstate";
import { _clearZnsNamesForTests } from "../../utils/useZnsNames";

jest.mock("../../electronBridge");
const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({ ...jest.requireActual("react-router-dom"), useNavigate: () => mockNavigate }));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { ipcRenderer } = require("../../electronBridge");

const UA = "utest1mine";
const answers: Record<string, unknown> = {};

const show = async (overrides: Record<string, unknown> = {}, renameWallet = jest.fn()) => {
  const info = new InfoClass();
  info.currencyName = "TAZ";
  const setSendTo = jest.fn();
  render(<Names renameWallet={renameWallet} />, {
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
  return { setSendTo, renameWallet };
};

beforeEach(() => {
  _clearZnsNamesForTests();
  mockNavigate.mockReset();
  Object.assign(answers, {
    "zns:names": {
      ok: true,
      names: [
        { name: "alice", address: UA, expiresAt: "1800000000" },
        { name: "other", address: "utest1other", expiresAt: "0" },
      ],
    },
    "zns:quote": { ok: true, available: true, usdPerYear: 18 },
    "zns:rate": {
      ok: true,
      sources: ["Gemini", "Bitfinex"],
      usdPerZec: 600,
      fetchedAt: Date.now(),
      expiresAt: Date.now() + 60000,
    },
    "zns:claim": {
      ok: true,
      to: "utest1treasury",
      memo: "ZNS:claim:1y:almatyvoter:utest1mine",
      usd: 18,
      usdPerZec: 600,
    },
  });
  ipcRenderer.invoke.mockReset();
  ipcRenderer.invoke.mockImplementation(async (channel: string) => answers[channel]);
});

const type = (value: string) => fireEvent.change(screen.getByPlaceholderText("alice"), { target: { value } });

const vt = (memo: string, time: number, status = ValueTransferStatusEnum.confirmed) =>
  ({ type: ValueTransferKindEnum.sent, memos: [memo], time, status }) as unknown as ValueTransferClass;

describe("Names", () => {
  it("lists the names of this wallet only, and can name the wallet after one", async () => {
    const { renameWallet } = await show();
    expect(await screen.findByText("alice.zec")).toBeInTheDocument();
    expect(screen.queryByText("other.zec")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Use as wallet name"));
    expect(renameWallet).toHaveBeenCalledWith(7, "alice.zec");
  });

  it("asks the exchanges only after the button, then opens the prefilled payment", async () => {
    const { setSendTo } = await show();
    type("AlmatyVoter.zec");
    fireEvent.click(await screen.findByText("Get the ZEC price", {}, { timeout: 3000 }));
    expect(await screen.findByText(/Gemini \+ Bitfinex/)).toBeInTheDocument();
    expect(ipcRenderer.invoke).toHaveBeenCalledWith("zns:quote", "almatyvoter", "test");
    fireEvent.click(await screen.findByText("Continue to payment"));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/send"));
    expect(ipcRenderer.invoke).toHaveBeenCalledWith("zns:claim", {
      name: "almatyvoter",
      chain: "test",
      address: UA,
      usd: 18,
      fetchedAt: expect.any(Number),
    });
    expect(setSendTo.mock.calls[0][0]).toMatchObject({
      address: "utest1treasury",
      amount: 0.0309,
      memoString: "ZNS:claim:1y:almatyvoter:utest1mine",
    });
  });

  it("explains missing consensus with per-exchange details and allows a retry", async () => {
    const success = answers["zns:rate"];
    answers["zns:rate"] = {
      ok: false,
      reason: "spread",
      diagnostics: [
        { name: "Coinbase", status: "unavailable" },
        { name: "Kraken", status: "stale" },
        { name: "Gemini", status: "fresh", price: 600 },
        { name: "Bitfinex", status: "fresh", price: 700 },
      ],
    };
    await show();
    type("almatyvoter");
    fireEvent.click(await screen.findByText("Get the ZEC price"));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("within 5%");
    expect(alert).toHaveTextContent("Coinbase: exchange unavailable");
    expect(alert).toHaveTextContent("Kraken: trade older than 5 minutes");
    expect(alert).toHaveTextContent("Gemini: $600.00/ZEC");
    expect(screen.queryByText("Continue to payment")).not.toBeInTheDocument();
    answers["zns:rate"] = success;
    fireEvent.click(screen.getByText("Get the ZEC price"));
    expect(await screen.findByText("Continue to payment")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("does not reuse an undated balance price for a purchase", async () => {
    await show({ zecPrice: 600 });
    type("almatyvoter");
    expect(await screen.findByText("Get the ZEC price")).toBeInTheDocument();
    expect(ipcRenderer.invoke).not.toHaveBeenCalledWith("zns:rate");
  });

  it("offers no payment for a taken name, or in a watch-only wallet", async () => {
    answers["zns:quote"] = { ok: true, available: false, usdPerYear: 18 };
    await show({ zecPrice: 600 });
    type("alice");
    expect(await screen.findByText("alice.zec is taken")).toBeInTheDocument();
    expect(screen.queryByText("Continue to payment")).not.toBeInTheDocument();
  });

  it("does not sell to a watch-only wallet", async () => {
    await show({ readOnly: true });
    expect(screen.queryByPlaceholderText("alice")).not.toBeInTheDocument();
  });

  it("does not sell a name twice while the first payment is on its way", async () => {
    await show({ zecPrice: 600, valueTransfers: [vt("ZNS:claim:1y:almatyvoter:utest1mine", Date.now() / 1000 - 60)] });
    type("almatyvoter");
    await waitFor(() => expect(ipcRenderer.invoke).toHaveBeenCalledWith("zns:quote", "almatyvoter", "test"));
    expect(screen.getAllByText(/^Paid\. The registry/)).toHaveLength(2);
    expect(screen.queryByText("almatyvoter.zec is free")).not.toBeInTheDocument();
    expect(screen.queryByText("Continue to payment")).not.toBeInTheDocument();
    type("almatyvoter2");
    fireEvent.click(await screen.findByText("Get the ZEC price"));
    expect(await screen.findByText("Continue to payment")).toBeInTheDocument();
  });

  it("says when the name was taken in the meantime or the list is out of reach", async () => {
    answers["zns:claim"] = { ok: false, reason: "taken" };
    answers["zns:names"] = { ok: false, reason: "network" };
    const { setSendTo } = await show({ zecPrice: 600 });
    expect(screen.getByText(/list of names is not available/)).toBeInTheDocument();
    type("almatyvoter");
    fireEvent.click(await screen.findByText("Get the ZEC price"));
    fireEvent.click(await screen.findByText("Continue to payment"));
    expect(await screen.findByText("almatyvoter.zec is taken")).toBeInTheDocument();
    expect(setSendTo).not.toHaveBeenCalled();
  });
});

describe("claims", () => {
  it("waits for a paid name until it is listed, the payment fails or an hour passes", () => {
    const now = 1_000_000;
    const paid = [
      vt("ZNS:claim:1y:newname:utest1x", now - 60),
      vt("ZNS:claim:1y:newname:utest1x", now - 50),
      vt("ZNS:claim:123456:forever:coded:utest1x", now - 60),
      vt("ZNS:claim:1y:listed:utest1x", now - 60),
      vt("ZNS:claim:1y:old:utest1x", now - 3_601),
      vt("ZNS:claim:1y:failed:utest1x", now - 60, ValueTransferStatusEnum.failed),
      { ...vt("ZNS:claim:1y:sentbyothers:utest1x", now - 60), type: ValueTransferKindEnum.received },
      vt("hello", now),
    ];
    expect(waitingClaims(paid, new Set(["listed"]), now)).toEqual(["newname", "coded"]);
  });

  it("rounds the price up with a margin", () => {
    expect(priceInZec(18, 676.07)).toBe(0.0275);
    expect(priceInZec(100, 103)).toBe(1);
    expect(priceInZec(100, 102.99)).toBe(1.0001);
  });
});

it("will not navigate to payment if the final quote changed", async () => {
  answers["zns:claim"] = { ok: true, usd: 180, usdPerZec: 600 };
  const { setSendTo } = await show();
  type("almatyvoter");
  fireEvent.click(await screen.findByText("Get the ZEC price"));
  fireEvent.click(await screen.findByText("Continue to payment"));
  await screen.findByText(/No reliable quote/);
  expect(setSendTo).not.toHaveBeenCalled();
});
