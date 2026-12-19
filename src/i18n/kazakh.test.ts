import en from "./translations/en.json";
import kk from "./translations/kk.json";
import { makeI18n, pickLanguage } from "./i18n";
import { LANGUAGE_NAMES } from "../components/settings/Pickers";

type Section = Record<string, string>;
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("Kazakh", () => {
  it("Tests that Names and Petitions have every text, with the same placeholders as English", () => {
    for (const section of ["names", "petitions"] as const) {
      const english = en[section] as Section;
      const kazakh = (kk as Record<string, Section>)[section];
      expect(Object.keys(kazakh).sort()).toEqual(Object.keys(english).sort());
      for (const key of Object.keys(english)) {
        expect(kazakh[key].trim()).not.toBe("");
        expect(placeholders(kazakh[key])).toEqual(placeholders(english[key]));
      }
    }
  });

  it("Tests that Kazakh shows on those screens and English everywhere else", () => {
    const i18n = makeI18n();
    expect(i18n.t("petitions.title", { locale: "kk" })).toBe("Петициялар");
    expect(i18n.t("petitions.valid", { locale: "kk", n: 3 })).toBe("Дұрыс қолтаңбалар: 3");
    expect(i18n.t("settings.title", { locale: "kk" })).toBe(i18n.t("settings.title", { locale: "en" }));
  });

  it("Tests that Kazakh is chosen by hand only, since most of the wallet is not translated", () => {
    expect(pickLanguage("kk", ["en-US"])).toBe("kk");
    expect(pickLanguage(undefined, ["kk-KZ", "ru-RU"])).toBe("ru");
    expect(pickLanguage(undefined, ["kk-KZ"])).toBe("en");
    expect(LANGUAGE_NAMES.kk.english).toMatch(/Names and Petitions only/);
  });
});
