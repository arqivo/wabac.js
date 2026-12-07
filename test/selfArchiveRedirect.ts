import test from "ava";

import { aqViewerRedirect } from "../src/response";

// AQ-PATCH(self-archive-redirect)
const COLL = "up7mc20h-destaatvan-overijssel-nl/";

test("AQ-PATCH viewer url of this collection -> original url + ts", (t) => {
  t.deepEqual(
    aqViewerRedirect(
      "https://overijssel.webarchief.online/destaatvan-overijssel-nl/20260616000627/https%3A%2F%2Fdestaatvan.overijssel.nl%2Fperspectiefnota-2022",
      COLL,
    ),
    {
      url: "https://destaatvan.overijssel.nl/perspectiefnota-2022",
      ts: "20260616000627",
    },
  );
});

test("AQ-PATCH viewer url: path-only and unencoded target", (t) => {
  t.deepEqual(
    aqViewerRedirect(
      "/destaatvan-overijssel-nl/20260616000627/https://destaatvan.overijssel.nl/a?b=1",
      COLL,
    ),
    { url: "https://destaatvan.overijssel.nl/a?b=1", ts: "20260616000627" },
  );
});

test("AQ-PATCH viewer url: other slug, non-viewer and missing coll untouched", (t) => {
  t.is(
    aqViewerRedirect(
      "https://overijssel.webarchief.online/other-site/20260616000627/https%3A%2F%2Fx.nl%2F",
      COLL,
    ),
    null,
  );
  t.is(
    aqViewerRedirect(
      "https://destaatvan.overijssel.nl/perspectiefnota-2022",
      COLL,
    ),
    null,
  );
  t.is(
    aqViewerRedirect(
      "https://web.archive.org/web/20200101000000/https://destaatvan.overijssel.nl/",
      COLL,
    ),
    null,
  );
  t.is(
    aqViewerRedirect(
      "/destaatvan-overijssel-nl/20260616000627/https%3A%2F%2Fx.nl%2F",
      "",
    ),
    null,
  );
});
