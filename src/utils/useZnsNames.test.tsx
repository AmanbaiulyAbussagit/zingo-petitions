import React from "react";
import { screen, act } from "@testing-library/react";
import { render } from "../test-utils";
import { useZnsNames, _clearZnsNamesForTests } from "./useZnsNames";
import { ServerChainNameEnum } from "../components/appstate";

jest.mock("../electronBridge");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { ipcRenderer } = require("../electronBridge");

const Probe: React.FC<{ address?: string; download?: boolean }> = ({ address, download = true }) => {
  const { nameOf, failed } = useZnsNames({ download });
  return <p data-testid="name">{`${nameOf(address)}|${failed}`}</p>;
};
const show = async (chain_name: ServerChainNameEnum, address?: string, download = true) => {
  const view = render(<Probe address={address} download={download} />, {
    contextOverrides: { currentWallet: { id: 1, chain_name } } as any,
  });
  await act(async () => {
    await Promise.resolve();
  });
  const text = screen.getByTestId("name").textContent;
  view.unmount();
  return text;
};
const list = (...names: [string, string][]) => ({
  ok: true,
  names: names.map(([name, address]) => ({ name, address, expiresAt: "0" })),
});

beforeEach(() => {
  _clearZnsNamesForTests();
  ipcRenderer.invoke.mockReset();
});

describe("useZnsNames", () => {
  it("finds the name of an address without putting the address in the request", async () => {
    ipcRenderer.invoke.mockResolvedValue(list(["alice", "u1a"], ["bob", "u1b"], ["al", "u1a"]));
    expect(await show(ServerChainNameEnum.mainChainName, "u1b")).toBe("bob.zec|false");
    expect(ipcRenderer.invoke.mock.calls).toEqual([["zns:names", "main"]]);
  });

  it("says when an address has more names, and stays empty without one", async () => {
    ipcRenderer.invoke.mockResolvedValue(list(["alice", "u1a"], ["al", "u1a"]));
    expect(await show(ServerChainNameEnum.mainChainName, "u1a")).toBe("alice.zec +1|false");
  });

  it("reports a failed download and asks nothing on regtest", async () => {
    ipcRenderer.invoke.mockResolvedValue({ ok: false, reason: "network" });
    expect(await show(ServerChainNameEnum.testChainName, "u1a")).toBe("|true");
  });

  it("reports a broken IPC call as a failed download, not an unhandled rejection", async () => {
    ipcRenderer.invoke.mockRejectedValue(new Error("no handler"));
    expect(await show(ServerChainNameEnum.testChainName, "u1a")).toBe("|true");
  });

  it("asks nothing on regtest", async () => {
    await show(ServerChainNameEnum.regtestChainName, "u1a");
    expect(ipcRenderer.invoke).not.toHaveBeenCalled();
  });

  it("without download, asks nothing and uses the list a names screen left behind", async () => {
    ipcRenderer.invoke.mockResolvedValue(list(["bob", "u1b"]));
    expect(await show(ServerChainNameEnum.mainChainName, "u1b", false)).toBe("|false");
    expect(ipcRenderer.invoke).not.toHaveBeenCalled();

    await show(ServerChainNameEnum.mainChainName, "u1b", true);
    ipcRenderer.invoke.mockClear();
    expect(await show(ServerChainNameEnum.mainChainName, "u1b", false)).toBe("bob.zec|false");
    expect(ipcRenderer.invoke).not.toHaveBeenCalled();
  });
});
