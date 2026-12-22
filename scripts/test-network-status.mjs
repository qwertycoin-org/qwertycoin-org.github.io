import { readFile } from "node:fs/promises";
import vm from "node:vm";

const script = await readFile(new URL("../js/network-status.js", import.meta.url), "utf8");
const identityUrl = "https://explorer.qwertycoin.org/api/v1/identity";
const overviewUrl = "https://explorer.qwertycoin.org/api/v1/overview";
const rewardsUrl = "https://explorer.qwertycoin.org/api/v1/epose/rewards";
const eposeUrl = "https://explorer.qwertycoin.org/api/v1/epose";
const genesisHash = "4f95857586e2c66063c277370eda99cd75897d773af09f0c3cd1e22f7e87db39";
const labels = {
  synchronized: "synchronisiert",
  syncPending: "Synchronisierung ausstehend",
  unavailable: "Daten derzeit nicht verfügbar",
  partial: "Ein Teil der Netzwerkdaten ist derzeit nicht verfügbar",
  updated: "Aktualisiert: {time}",
  eposeUnavailable: "EPoSe-Statistiken derzeit nicht verfügbar",
  ratio: "{qualified} / {registered} qualifiziert"
};

const validIdentity = {
  status: "success",
  data: {
    block_count: 1505,
    tip_height: 1504,
    network: "mainnet",
    compatible: true,
    snapshot_current: true,
    rpc_db_anchor_matches: true,
    chain_anchor: {
      height: 1504,
      hash: "a".repeat(64)
    }
  }
};

const validOverview = {
  status: "success",
  data: {
    block_count: 1505,
    tip_height: 1504,
    tip_hash: "d".repeat(64),
    network: {
      status: true,
      current: true,
      testnet: false,
      stagenet: false,
      current_hf_version: 17,
      height: 1505,
      observer_block_count: 1505,
      observer_tip_height: 1504,
      top_block_hash: "d".repeat(64),
      rpc_db_anchor_matches: true
    },
    supply: {
      calculation_version: "actual-coinbase-minus-fees-v1",
      minted_supply_atomic: "2299566297378765",
      availability: "current",
      complete: true,
      genesis_hash: genesisHash,
      block_count: 1505,
      indexed_block_count: 1505,
      indexed_through_height: 1504,
      indexed_through_hash: "d".repeat(64),
      tip_height: 1504,
      tip_hash: "d".repeat(64)
    },
    blocks: [{ height: 1504, hash: "d".repeat(64) }]
  }
};

const validEpose = {
  status: "success",
  data: {
    enabled: true,
    protocol_version: 2,
    current_epoch: 2,
    epoch_start_height: 1440,
    epoch_end_height: 2159,
    service_node_count: 10,
    qualified_count: 6,
    qualification_availability: "current",
    observer_block_count: 1505,
    observer_tip_height: 1504,
    snapshot_block_count: 1505,
    snapshot_tip_height: 1504,
    snapshot_tip_hash: "b".repeat(64),
    snapshot_consistency: "anchored",
    state_hash: "c".repeat(64)
  }
};

const validRewards = {
  status: "success",
  data: {
    protocol_version: 2,
    height: 1505,
    epoch: 1,
    qualified_count: 7,
    availability: "unsupported",
    preview_available: false,
    snapshot_block_count: 1505,
    snapshot_tip_height: 1504,
    snapshot_tip_hash: "b".repeat(64),
    snapshot_consistency: "anchored"
  }
};

function createElement(textContent = "") {
  return {
    textContent,
    hidden: false,
    dataset: {},
    attributes: {},
    setAttribute(name, value) {
      this.attributes[name] = value;
    }
  };
}

function createHarness(fetchImpl) {
  const statusRoot = createElement();
  const statusMessage = createElement();
  const statusElements = new Map();
  const networkDataElement = createElement(JSON.stringify({
    locale: "de",
    labels,
    config: {
      epochLengthBlocks: 720,
      protocolVersion: 2,
      genesisHash,
      hardforkVersion: 17,
      emissionBaselineAtomic: "18446744073709551"
    }
  }));

  function elementsFor(name) {
    if (!statusElements.has(name)) statusElements.set(name, [createElement()]);
    return statusElements.get(name);
  }

  const document = {
    readyState: "complete",
    documentElement: { lang: "de" },
    getElementById(id) {
      return id === "qwc-network-data" ? networkDataElement : null;
    },
    querySelector(selector) {
      if (selector === "[data-network-status]") return statusRoot;
      if (selector === "[data-status-message]") return statusMessage;
      return null;
    },
    querySelectorAll(selector) {
      const match = selector.match(/^\[data-status="([^"]+)"\]$/);
      return match ? elementsFor(match[1]) : [];
    }
  };

  const context = {
    AbortController,
    document,
    fetch: fetchImpl,
    window: {
      QWC_DISABLE_AUTO_STATUS: true,
      addEventListener() {},
      clearTimeout() {},
      setTimeout(callback) {
        callback();
        return 0;
      }
    }
  };
  context.window.document = document;
  context.window.fetch = fetchImpl;

  vm.createContext(context);
  vm.runInContext(script, context, { filename: "network-status.js" });

  return {
    api: context.window.__QWC_NETWORK_STATUS_TEST__,
    statusRoot,
    statusMessage,
    value(name) {
      return elementsFor(name)[0].textContent;
    }
  };
}

function response(payload, ok = true) {
  return {
    ok,
    async json() {
      return payload;
    }
  };
}

function routeFetch(identityResponse, overviewResponse, eposeResponse, requests = [], rewardsResponse = response(validRewards)) {
  return async (url, options) => {
    requests.push({ url, options });
    if (url === identityUrl) return identityResponse;
    if (url === overviewUrl) return overviewResponse;
    if (url === rewardsUrl) return rewardsResponse;
    if (url === eposeUrl) return eposeResponse;
    throw new Error(`Unexpected URL: ${url}`);
  };
}

async function runScenario(identityResponse, overviewResponse, eposeResponse, requests = [], rewardsResponse = response(validRewards)) {
  const harness = createHarness(routeFetch(identityResponse, overviewResponse, eposeResponse, requests, rewardsResponse));
  await harness.api.loadNetworkStatus();
  return harness;
}

function withEpose(changes) {
  return {
    ...validEpose,
    data: { ...validEpose.data, ...changes }
  };
}

function withOverview(changes) {
  return {
    ...validOverview,
    data: { ...validOverview.data, ...changes }
  };
}

function withOverviewNetwork(changes) {
  return withOverview({
    network: { ...validOverview.data.network, ...changes }
  });
}

function withOverviewSupply(changes) {
  return withOverview({
    supply: { ...validOverview.data.supply, ...changes }
  });
}

const requests = [];
const valid = await runScenario(
  response(validIdentity),
  response(validOverview),
  response(validEpose),
  requests
);

if (requests.length !== 4
    || requests[0].url !== identityUrl
    || requests[1].url !== overviewUrl
    || requests[2].url !== eposeUrl
    || requests[3].url !== rewardsUrl
    || requests.some(({ options }) => options?.method === "POST" || options?.body)) {
  throw new Error("Network status must use all public read-only status APIs");
}
if (valid.value("height") !== "1505" || valid.value("epoch") !== "2"
    || valid.value("top-hash") !== "a".repeat(64)) {
  throw new Error("Valid identity response should render height, epoch and tip hash");
}
if (valid.value("service-nodes") !== "10" || valid.value("qualified") !== "6"
    || valid.value("epose-hash") !== "c".repeat(64)
    || valid.value("qualification-ratio") !== "6 / 10 qualifiziert") {
  throw new Error("Valid anchored EPoSE response should render all service statistics");
}
if (valid.value("nettype") !== "mainnet" || valid.value("sync") !== labels.synchronized) {
  throw new Error("Valid identity response should render verified Mainnet state");
}
if (!valid.value("updated-at").startsWith("Aktualisiert:")) {
  throw new Error("Valid responses should render localized update time");
}
if (valid.statusRoot.dataset.state !== "ready"
    || valid.statusMessage.textContent !== "" || valid.statusMessage.hidden !== true) {
  throw new Error("Complete network data should render the ready state without a warning");
}

const zeroQualified = await runScenario(
  response(validIdentity),
  response(validOverview),
  response(withEpose({ qualified_count: 0 }))
);
if (zeroQualified.value("qualified") !== "0"
    || zeroQualified.value("qualification-ratio") !== "0 / 10 qualifiziert") {
  throw new Error("A valid zero qualified count must remain visible");
}

for (const [name, eposeResponse] of [
  ["http-error", response({}, false)],
  ["error-status", response({ status: "error", data: validEpose.data })],
  ["missing-data", response({ status: "success" })],
  ["disabled", response(withEpose({ enabled: false }))],
  ["wrong-protocol", response(withEpose({ protocol_version: 3 }))],
  ["epoch-string", response(withEpose({ current_epoch: "2" }))],
  ["epoch-start-mismatch", response(withEpose({ epoch_start_height: 1439 }))],
  ["epoch-end-mismatch", response(withEpose({ epoch_end_height: 2160 }))],
  ["service-count-string", response(withEpose({ service_node_count: "10" }))],
  ["qualified-over-total", response(withEpose({ qualified_count: 11 }))],
  ["qualification-stale", response(withEpose({ qualification_availability: "stale" }))],
  ["unanchored", response(withEpose({ snapshot_consistency: "unanchored" }))],
  ["snapshot-height-mismatch", response(withEpose({ snapshot_block_count: 1506 }))],
  ["observer-height-mismatch", response(withEpose({ observer_tip_height: 1503 }))],
  ["snapshot-outside-epoch", response(withEpose({ snapshot_tip_height: 1439, snapshot_block_count: 1440, observer_tip_height: 1439, observer_block_count: 1440 }))],
  ["invalid-tip-hash", response(withEpose({ snapshot_tip_hash: "abc" }))],
  ["invalid-state-hash", response(withEpose({ state_hash: "abc" }))],
  ["timeout", Promise.reject(new DOMException("The operation was aborted.", "AbortError"))]
]) {
  const harness = await runScenario(response(validIdentity), response(validOverview), eposeResponse);
  if (harness.value("height") !== "1505" || harness.value("epoch") !== "2") {
    throw new Error(`${name} must preserve valid identity and derived epoch data`);
  }
  if (harness.value("service-nodes") !== "—" || harness.value("qualified") !== "—"
      || harness.value("epose-hash") !== "—") {
    throw new Error(`${name} must not render unverified EPoSE data`);
  }
  if (harness.statusRoot.dataset.state !== "partial"
      || harness.statusMessage.textContent !== labels.partial) {
    throw new Error(`${name} should render a localized partial state`);
  }
}

const identityRaceFallback = await runScenario(
  response({
    ...validIdentity,
    data: {
      ...validIdentity.data,
      compatible: false,
      rpc_db_anchor_matches: false
    }
  }),
  response(validOverview),
  response(validEpose)
);
if (identityRaceFallback.value("height") !== "1505"
    || identityRaceFallback.value("top-hash") !== "d".repeat(64)
    || identityRaceFallback.value("nettype") !== "mainnet"
    || identityRaceFallback.value("sync") !== labels.synchronized
    || identityRaceFallback.value("service-nodes") !== "10"
    || identityRaceFallback.value("qualified") !== "6"
    || identityRaceFallback.statusRoot.dataset.state !== "ready"
    || identityRaceFallback.statusMessage.textContent !== ""
    || identityRaceFallback.statusMessage.hidden !== true) {
  throw new Error("A verified overview must preserve network height during a transient identity race");
}

const transientRpcRaceFallback = await runScenario(
  response({
    ...validIdentity,
    data: {
      ...validIdentity.data,
      compatible: false,
      rpc_db_anchor_matches: false
    }
  }),
  response(withOverviewNetwork({
    height: 1506,
    top_block_hash: "e".repeat(64),
    rpc_db_anchor_matches: false
  })),
  response(validEpose)
);
if (transientRpcRaceFallback.value("height") !== "1505"
    || transientRpcRaceFallback.value("top-hash") !== "d".repeat(64)
    || transientRpcRaceFallback.value("sync") !== labels.syncPending
    || transientRpcRaceFallback.value("service-nodes") !== "10"
    || transientRpcRaceFallback.value("qualified") !== "6"
    || transientRpcRaceFallback.statusRoot.dataset.state !== "partial"
    || transientRpcRaceFallback.statusMessage.textContent !== labels.partial) {
  throw new Error("A canonical DB snapshot must preserve height while its RPC anchor catches up");
}

for (const [name, identityResponse] of [
  ["identity-http-error", response({}, false)],
  ["identity-error-status", response({ status: "error", data: validIdentity.data })],
  ["identity-height-string", response({ ...validIdentity, data: { ...validIdentity.data, block_count: "1505" } })],
  ["identity-height-mismatch", response({ ...validIdentity, data: { ...validIdentity.data, block_count: 1506 } })],
  ["identity-wrong-network", response({ ...validIdentity, data: { ...validIdentity.data, network: "testnet" } })],
  ["identity-incompatible", response({ ...validIdentity, data: { ...validIdentity.data, compatible: false } })],
  ["identity-stale", response({ ...validIdentity, data: { ...validIdentity.data, snapshot_current: false } })],
  ["identity-anchor-mismatch", response({ ...validIdentity, data: { ...validIdentity.data, rpc_db_anchor_matches: false } })],
  ["identity-invalid-hash", response({ ...validIdentity, data: { ...validIdentity.data, chain_anchor: { height: 1504, hash: "abc" } } })]
]) {
  const harness = await runScenario(identityResponse, response({}, false), response(validEpose));
  if (harness.value("height") !== "—" || harness.value("top-hash") !== "—") {
    throw new Error(`${name} must not render unverified identity data`);
  }
  if (harness.value("epoch") !== "2" || harness.value("service-nodes") !== "10"
      || harness.value("qualified") !== "6") {
    throw new Error(`${name} must preserve independently anchored EPoSE data`);
  }
  if (harness.statusRoot.dataset.state !== "partial") {
    throw new Error(`${name} should render a partial state`);
  }
}

const invalidIdentity = response({
  ...validIdentity,
  data: {
    ...validIdentity.data,
    compatible: false,
    rpc_db_anchor_matches: false
  }
});

for (const [name, overviewResponse] of [
  ["overview-http-error", response({}, false)],
  ["overview-error-status", response({ status: "error", data: validOverview.data })],
  ["overview-missing-data", response({ status: "success" })],
  ["overview-count-string", response(withOverview({ block_count: "1505" }))],
  ["overview-height-mismatch", response(withOverview({ block_count: 1506 }))],
  ["overview-invalid-tip-hash", response(withOverview({ tip_hash: "abc" }))],
  ["overview-network-not-ready", response(withOverviewNetwork({ status: false }))],
  ["overview-network-stale", response(withOverviewNetwork({ current: false }))],
  ["overview-testnet", response(withOverviewNetwork({ testnet: true }))],
  ["overview-stagenet", response(withOverviewNetwork({ stagenet: true }))],
  ["overview-hardfork-mismatch", response(withOverviewNetwork({ current_hf_version: 18 }))],
  ["overview-network-height-invalid", response(withOverviewNetwork({ height: "1505" }))],
  ["overview-network-height-too-far", response(withOverviewNetwork({ height: 1507 }))],
  ["overview-observer-count-mismatch", response(withOverviewNetwork({ observer_block_count: 1504 }))],
  ["overview-observer-tip-mismatch", response(withOverviewNetwork({ observer_tip_height: 1503 }))],
  ["overview-network-hash-invalid", response(withOverviewNetwork({ top_block_hash: "abc" }))],
  ["overview-rpc-anchor-invalid", response(withOverviewNetwork({ rpc_db_anchor_matches: "false" }))],
  ["overview-supply-stale", response(withOverviewSupply({ availability: "stale" }))],
  ["overview-supply-incomplete", response(withOverviewSupply({ complete: false }))],
  ["overview-genesis-mismatch", response(withOverviewSupply({ genesis_hash: "e".repeat(64) }))],
  ["overview-supply-count-mismatch", response(withOverviewSupply({ block_count: 1504 }))],
  ["overview-indexed-count-mismatch", response(withOverviewSupply({ indexed_block_count: 1504 }))],
  ["overview-indexed-height-mismatch", response(withOverviewSupply({ indexed_through_height: 1503 }))],
  ["overview-indexed-hash-mismatch", response(withOverviewSupply({ indexed_through_hash: "e".repeat(64) }))],
  ["overview-supply-tip-height-mismatch", response(withOverviewSupply({ tip_height: 1503 }))],
  ["overview-supply-tip-hash-mismatch", response(withOverviewSupply({ tip_hash: "e".repeat(64) }))],
  ["overview-blocks-missing", response(withOverview({ blocks: [] }))],
  ["overview-block-height-mismatch", response(withOverview({ blocks: [{ height: 1503, hash: "d".repeat(64) }] }))],
  ["overview-block-hash-mismatch", response(withOverview({ blocks: [{ height: 1504, hash: "e".repeat(64) }] }))],
  ["overview-timeout", Promise.reject(new DOMException("The operation was aborted.", "AbortError"))]
]) {
  const harness = await runScenario(invalidIdentity, overviewResponse, response(validEpose));
  if (harness.value("height") !== "—" || harness.value("top-hash") !== "—") {
    throw new Error(`${name} must not render an unverified overview height`);
  }
  if (harness.value("epoch") !== "2" || harness.value("service-nodes") !== "10"
      || harness.value("qualified") !== "6") {
    throw new Error(`${name} must preserve independently anchored EPoSE data`);
  }
  if (harness.statusRoot.dataset.state !== "partial"
      || harness.statusMessage.textContent !== labels.partial) {
    throw new Error(`${name} should render a localized partial state`);
  }
}

const unavailable = await runScenario(response({}, false), response({}, false), response({}, false));
if (unavailable.value("height") !== "—" || unavailable.value("epoch") !== "—"
    || unavailable.value("service-nodes") !== "—" || unavailable.value("qualified") !== "—") {
  throw new Error("Unavailable endpoints must not render invented network data");
}
if (unavailable.value("updated-at") !== labels.unavailable
    || unavailable.statusRoot.dataset.state !== "error"
    || unavailable.statusMessage.textContent !== labels.unavailable) {
  throw new Error("Unavailable endpoints should render a localized error state");
}

// Finalized reward qualification is independent of ongoing qualification.
if (valid.value("reward-qualified") !== "7"
    || valid.value("reward-period") !== "Source epoch 1 → payout epoch 2"
    || !valid.value("supply-share").startsWith("12,47%")
    || valid.value("minted-supply").replace(/\s/g, " ") !== "23 Mio.") {
  throw new Error("Finalized rewards and localized supply must render from verified data");
}
if (zeroQualified.value("reward-qualified") !== "7") {
  throw new Error("An ongoing epoch starting at zero must not erase finalized reward qualification");
}

function withRewards(changes) {
  return { ...validRewards, data: { ...validRewards.data, ...changes } };
}
for (const count of [0, 17]) {
  const h = await runScenario(response(validIdentity), response(validOverview), response(validEpose), [], response(withRewards({ qualified_count: count })));
  if (h.value("reward-qualified") !== String(count)) throw new Error("Real zero and source counts above current registration must remain valid");
}

for (const [name, rewardsResponse] of [
  ["http-error", response({}, false)],
  ["missing-data", response({ status: "success" })],
  ["error-status", response({ ...validRewards, status: "error" })],
  ["unanchored", response(withRewards({ snapshot_consistency: "unanchored" }))],
  ["wrong-protocol", response(withRewards({ protocol_version: 3 }))],
  ["wrong-count-type", response(withRewards({ qualified_count: "7" }))],
  ["negative-count", response(withRewards({ qualified_count: -1 }))],
  ["unsafe-count", response(withRewards({ qualified_count: Number.MAX_SAFE_INTEGER + 1 }))],
  ["wrong-source", response(withRewards({ epoch: 2 }))],
  ["wrong-height", response(withRewards({ height: 1504 }))],
  ["different-tip-height", response(withRewards({ snapshot_tip_height: 1503 }))],
  ["different-block-count", response(withRewards({ snapshot_block_count: 1504 }))],
  ["different-fork", response(withRewards({ snapshot_tip_hash: "f".repeat(64) }))],
  ["timeout", Promise.reject(new DOMException("Aborted", "AbortError"))]
]) {
  const h = await runScenario(response(validIdentity), response(validOverview), response(validEpose), [], rewardsResponse);
  if (h.value("reward-qualified") !== "—" || h.value("reward-period") !== labels.unavailable
      || h.value("qualified") !== "6" || h.value("height") !== "1505"
      || h.statusRoot.dataset.state !== "partial") {
    throw new Error(`${name}: reward failures must not fabricate qualification or erase independent data`);
  }
}

// The preview targets the next block: at the boundary it uses the newly closed epoch.
const boundary = await runScenario(response(validIdentity), response(validOverview), response(withEpose({
  snapshot_tip_height: 2159, snapshot_block_count: 2160,
  observer_tip_height: 2159, observer_block_count: 2160
})), [], response(withRewards({
  height: 2160, epoch: 2, snapshot_tip_height: 2159, snapshot_block_count: 2160
})));
if (boundary.value("reward-period") !== "Source epoch 2 → payout epoch 3") {
  throw new Error("Reward source must follow the next-block payout epoch at the boundary");
}

for (const changes of [
  { minted_supply_atomic: undefined }, { minted_supply_atomic: 2299566297378765 },
  { minted_supply_atomic: "-1" }, { minted_supply_atomic: "1.5" },
  { minted_supply_atomic: "1e8" }, { minted_supply_atomic: "1".repeat(21) },
  { calculation_version: "unverified" }, { availability: "stale" },
  { complete: false }, { genesis_hash: "f".repeat(64) }
]) {
  const h = await runScenario(response(validIdentity), response(withOverviewSupply(changes)), response(validEpose));
  if (h.value("minted-supply") !== "—" || h.value("supply-share") !== labels.unavailable
      || h.value("height") !== "1505" || h.value("reward-qualified") !== "7"
      || h.statusRoot.dataset.state !== "partial") {
    throw new Error("Invalid or stale supply must not be shown, but independent metrics must remain");
  }
}
for (const [atomic, percent] of [["0", "0,00%"], ["18446744073709551", "100,00%"], ["20291418481080506", "110,00%"]]) {
  const h = await runScenario(response(validIdentity), response(withOverviewSupply({ minted_supply_atomic: atomic })), response(validEpose));
  if (!h.value("supply-share").startsWith(percent)) throw new Error("Base-emission share must use exact integer arithmetic without a 100% hard cap");
}

let goodRefresh = true;
const refreshing = createHarness((url, options) => routeFetch(
  response(validIdentity), response(goodRefresh ? validOverview : withOverviewSupply({ availability: "stale" })),
  response(validEpose), [], response(goodRefresh ? validRewards : withRewards({ epoch: 0 }))
)(url, options));
await refreshing.api.loadNetworkStatus();
goodRefresh = false;
await refreshing.api.loadNetworkStatus();
if (refreshing.value("reward-qualified") !== "—" || refreshing.value("minted-supply") !== "—") {
  throw new Error("A failed refresh must clear prior reward and supply values");
}

console.log("QWC network status checks passed (including reward-source rollover and exact supply)");
