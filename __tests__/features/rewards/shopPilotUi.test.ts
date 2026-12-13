// @vitest-environment jsdom
import React, { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { ShopPilot } from "@/components/rewards/ShopPilot";
import { getShopPilot, manageShopPilot } from "@/app/actions/shopPilot";

vi.mock("@/app/actions/shopPilot", () => ({
  getShopPilot: vi.fn(),
  manageShopPilot: vi.fn(),
}));

const reward = {
  id: crypto.randomUUID(),
  title: "Coffee",
  sku: "TEST-1",
  points: 90,
  terms: "b".repeat(64),
};
const rider = crypto.randomUUID();

function button(label: string) {
  const match = Array.from(document.querySelectorAll("button")).find(
    (el) => el.textContent === label,
  );
  if (!match) throw new Error("Missing button " + label);
  return match;
}
async function fill(selector: string, value: string) {
  const el = document.querySelector(selector)!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(el),
      "value",
    )!.set!.call(el, value);
    el.dispatchEvent(
      new Event(el.tagName === "SELECT" ? "change" : "input", {
        bubbles: true,
      }),
    );
  });
}
it.each([true, false])(
  "reviews invitation and blocks a changed release version (%s)",
  async (stale) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("React", React);
    vi.mocked(getShopPilot).mockResolvedValue({
      data: { rewards: [reward], invitations: [] },
    });
    vi.mocked(manageShopPilot).mockReset().mockResolvedValue({});
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    const render = (version: number) =>
      act(async () =>
        root.render(createElement(ShopPilot, { version, disabled: true })),
      );
    try {
      await render(1);
      await fill("input[placeholder='Rider UUID']", rider);
      await fill("select", reward.id);
      const date = new Date(Date.now() + 86400000);
      await fill(
        "input[type='datetime-local']",
        new Date(date.getTime() - date.getTimezoneOffset() * 60000)
          .toISOString()
          .slice(0, 16),
      );
      await act(async () => button("Review invitation").click());
      expect(button("Confirm").disabled).toBe(true);
      await fill("textarea", "Approved pilot");
      if (stale) await render(2);
      expect(button("Confirm").disabled).toBe(stale);
      await act(async () => button("Confirm").click());
      if (stale) expect(manageShopPilot).not.toHaveBeenCalled();
      else
        expect(manageShopPilot).toHaveBeenCalledWith(
          expect.objectContaining({
            action: "invite",
            rider,
            reward: reward.id,
            terms: reward.terms,
            price: 90,
            version: 1,
            reason: "Approved pilot",
          }),
        );
    } finally {
      await act(async () => root.unmount());
      host.remove();
      vi.unstubAllGlobals();
    }
  },
);
