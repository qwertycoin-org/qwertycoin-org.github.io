const statusRoot = document.querySelector("[data-network-status]");
const statusMessage = document.querySelector("[data-status-message]");
const networkDataElement = document.getElementById("qwc-network-data");
let networkData = {};

try {
  networkData = networkDataElement?.textContent ? JSON.parse(networkDataElement.textContent) : {};
} catch {
  networkData = {};
}

const locale = networkData.locale || document.documentElement.lang || "en";
const labels = networkData.labels || {};
const config = networkData.config || {};
const timeoutMs = 8000;
const emptyValue = "—";

function setStatusMessage(value = "") {
  if (!statusMessage) return;
  statusMessage.textContent = value;
  statusMessage.hidden = !value;
}

function setValue(name, value) {
  for (const element of document.querySelectorAll(`[data-status="${name}"]`)) {
    element.textContent = value;
  }
}

function label(name, fallback) {
  return labels[name] || fallback;
}

function interpolate(value, params) {
  return String(value).replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key) => params[key] ?? `{${key}}`);
}

function isValidBlockHeight(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function getIdentityData(payload) {
  const identity = payload?.data;
  if (payload?.status !== "success" || !identity || typeof identity !== "object") {
    throw new Error("Invalid explorer identity response");
  }
  if (!isValidBlockHeight(identity.block_count)
      || !isValidBlockHeight(identity.tip_height)
      || identity.block_count !== identity.tip_height + 1
      || identity.network !== "mainnet"
      || identity.compatible !== true
      || identity.snapshot_current !== true
      || identity.rpc_db_anchor_matches !== true
      || identity.chain_anchor?.height !== identity.tip_height
      || !/^[0-9a-f]{64}$/i.test(identity.chain_anchor?.hash || "")) {
    throw new Error("Unverified explorer identity");
  }
  return identity;
}

function isValidHash(value) {
  return typeof value === "string" && /^[0-9a-f]{64}$/i.test(value);
}

function getOverviewData(payload) {
  const overview = payload?.data;
  const network = overview?.network;
  const supply = overview?.supply;
  const tipBlock = overview?.blocks?.[0];
  const genesisHash = config.genesisHash;
  const hardforkVersion = Number(config.hardforkVersion);

  if (payload?.status !== "success" || !overview || typeof overview !== "object"
      || !network || typeof network !== "object"
      || !supply || typeof supply !== "object"
      || !tipBlock || typeof tipBlock !== "object") {
    throw new Error("Invalid explorer overview response");
  }
  if (!isValidHash(genesisHash)
      || !Number.isSafeInteger(hardforkVersion) || hardforkVersion <= 0
      || !Number.isSafeInteger(overview.block_count) || overview.block_count <= 0
      || !isValidBlockHeight(overview.tip_height)
      || overview.block_count !== overview.tip_height + 1
      || !isValidHash(overview.tip_hash)
      || network.status !== true
      || network.current !== true
      || network.testnet !== false
      || network.stagenet !== false
      || network.current_hf_version !== hardforkVersion
      || !Number.isSafeInteger(network.height) || network.height <= 0
      || Math.abs(network.height - overview.block_count) > 1
      || network.observer_block_count !== overview.block_count
      || network.observer_tip_height !== overview.tip_height
      || !isValidHash(network.top_block_hash)
      || typeof network.rpc_db_anchor_matches !== "boolean"
      || supply.availability !== "current"
      || supply.complete !== true
      || supply.genesis_hash !== genesisHash
      || supply.block_count !== overview.block_count
      || supply.indexed_block_count !== overview.block_count
      || supply.indexed_through_height !== overview.tip_height
      || supply.indexed_through_hash !== overview.tip_hash
      || supply.tip_height !== overview.tip_height
      || supply.tip_hash !== overview.tip_hash
      || tipBlock.height !== overview.tip_height
      || tipBlock.hash !== overview.tip_hash) {
    throw new Error("Unverified explorer overview snapshot");
  }
  return overview;
}

function getEposeData(payload) {
  const epose = payload?.data;
  const epochLength = Number(config.epochLengthBlocks);
  const protocolVersion = Number(config.protocolVersion);

  if (payload?.status !== "success" || !epose || typeof epose !== "object") {
    throw new Error("Invalid explorer EPoSE response");
  }
  if (!Number.isSafeInteger(epochLength) || epochLength <= 0
      || !Number.isSafeInteger(protocolVersion) || protocolVersion <= 0
      || epose.enabled !== true
      || epose.protocol_version !== protocolVersion
      || !isValidBlockHeight(epose.current_epoch)
      || !Number.isSafeInteger(epose.current_epoch * epochLength)
      || !isValidBlockHeight(epose.epoch_start_height)
      || !isValidBlockHeight(epose.epoch_end_height)
      || epose.epoch_start_height !== epose.current_epoch * epochLength
      || !Number.isSafeInteger(epose.epoch_start_height + epochLength - 1)
      || epose.epoch_end_height !== epose.epoch_start_height + epochLength - 1
      || !isValidBlockHeight(epose.service_node_count)
      || !isValidBlockHeight(epose.qualified_count)
      || epose.qualified_count > epose.service_node_count
      || epose.qualification_availability !== "current"
      || epose.snapshot_consistency !== "anchored"
      || !Number.isSafeInteger(epose.snapshot_block_count)
      || epose.snapshot_block_count <= 0
      || !isValidBlockHeight(epose.snapshot_tip_height)
      || epose.snapshot_block_count !== epose.snapshot_tip_height + 1
      || epose.observer_block_count !== epose.snapshot_block_count
      || epose.observer_tip_height !== epose.snapshot_tip_height
      || epose.snapshot_tip_height < epose.epoch_start_height
      || epose.snapshot_tip_height > epose.epoch_end_height
      || !isValidHash(epose.snapshot_tip_hash)
      || !isValidHash(epose.state_hash)) {
    throw new Error("Unverified explorer EPoSE snapshot");
  }
  return epose;
}

function getRewardData(payload, epose) {
  const rewards = payload?.data;
  const epochLength = Number(config.epochLengthBlocks);
  if (payload?.status !== "success" || !epose || !rewards
      || rewards.protocol_version !== epose.protocol_version
      || rewards.snapshot_consistency !== "anchored"
      || rewards.snapshot_block_count !== epose.snapshot_block_count
      || rewards.snapshot_tip_height !== epose.snapshot_tip_height
      || rewards.snapshot_tip_hash !== epose.snapshot_tip_hash
      || rewards.height !== rewards.snapshot_block_count
      || !isValidBlockHeight(rewards.qualified_count)
      || !isValidBlockHeight(rewards.epoch)
      || rewards.epoch !== Math.max(0, Math.floor(rewards.height / epochLength) - 1)) {
    throw new Error("Unverified reward-source snapshot");
  }
  // availability/preview_available describe payee preview support, not the
  // finalized qualification count. Source membership can exceed today's registry.
  return rewards;
}

function getSupplyDisplay(overview) {
  const atomic = overview.supply.minted_supply_atomic;
  const baseline = config.emissionBaselineAtomic;
  if (typeof atomic !== "string" || !/^(0|[1-9][0-9]{0,19})$/.test(atomic)
      || typeof baseline !== "string" || !/^[1-9][0-9]{0,19}$/.test(baseline)
      || overview.supply.calculation_version !== "actual-coinbase-minus-fees-v1") {
    throw new Error("Invalid minted supply");
  }
  const amount = BigInt(atomic);
  // Integer arithmetic preserves atomic precision. Only display rounding uses
  // numbers; the denominator is a base-emission reference, not a hard cap.
  const wholeCoins = amount / 100000000n;
  const percentHundredths = (amount * 10000n + BigInt(baseline) / 2n) / BigInt(baseline);
  if (wholeCoins > BigInt(Number.MAX_SAFE_INTEGER)
      || percentHundredths > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("Supply display exceeds safe range");
  }
  return {
    amount: new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 2 }).format(Number(wholeCoins)),
    percent: new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(percentHundredths) / 100)
  };
}

async function loadNetworkStatus() {
  if (!statusRoot) return;

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const [identityResult, overviewResult, eposeResult, rewardsResult] = await Promise.allSettled([
      fetch("https://explorer.qwertycoin.org/api/v1/identity", {
        signal: controller.signal
      }),
      fetch("https://explorer.qwertycoin.org/api/v1/overview", {
        signal: controller.signal
      }),
      fetch("https://explorer.qwertycoin.org/api/v1/epose", {
        signal: controller.signal
      }),
      fetch("https://explorer.qwertycoin.org/api/v1/epose/rewards", {
        signal: controller.signal
      })
    ]);

    let hasNetwork = false;
    let networkSynchronized = false;
    let hasEpose = false;
    let hasRewards = false;
    let hasSupply = false;
    let overview;
    let epose;

    if (overviewResult.status === "fulfilled" && overviewResult.value.ok) {
      try {
        overview = getOverviewData(await overviewResult.value.json());
        const supply = getSupplyDisplay(overview);
        setValue("minted-supply", supply.amount);
        setValue("supply-share", interpolate(label("supplyShare", "{percent}% of base emission"), { percent: supply.percent }));
        hasSupply = true;
      } catch {
        // A missing supply amount must not discard an otherwise verified height.
      }
    }
    if (!hasSupply) {
      setValue("minted-supply", emptyValue);
      setValue("supply-share", label("unavailable", "currently unavailable"));
    }

    if (identityResult.status === "fulfilled" && identityResult.value.ok) {
      try {
        const identity = getIdentityData(await identityResult.value.json());
        hasNetwork = true;
        networkSynchronized = true;

        setValue("height", String(identity.block_count));
        setValue("sync", label("synchronized", "synchronized"));
        setValue("nettype", identity.network);
        setValue("top-hash", identity.chain_anchor.hash);

        const epochLength = Number(config.epochLengthBlocks);
        if (Number.isSafeInteger(epochLength) && epochLength > 0) {
          setValue("epoch", String(Math.floor(identity.tip_height / epochLength)));
        } else {
          setValue("epoch", emptyValue);
        }
      } catch {
        hasNetwork = false;
      }
    }

    if (!hasNetwork && overview) {
      try {
        hasNetwork = true;
        networkSynchronized = overview.network.rpc_db_anchor_matches === true
          && overview.network.height === overview.block_count
          && overview.network.top_block_hash === overview.tip_hash;

        setValue("height", String(overview.block_count));
        setValue("sync", networkSynchronized
          ? label("synchronized", "synchronized")
          : label("syncPending", "sync pending"));
        setValue("nettype", "mainnet");
        setValue("top-hash", overview.tip_hash);

        const epochLength = Number(config.epochLengthBlocks);
        if (Number.isSafeInteger(epochLength) && epochLength > 0) {
          setValue("epoch", String(Math.floor(overview.tip_height / epochLength)));
        } else {
          setValue("epoch", emptyValue);
        }
      } catch {
        hasNetwork = false;
        networkSynchronized = false;
      }
    }

    if (eposeResult.status === "fulfilled" && eposeResult.value.ok) {
      try {
        epose = getEposeData(await eposeResult.value.json());
        hasEpose = true;

        setValue("epoch", String(epose.current_epoch));
        setValue("service-nodes", String(epose.service_node_count));
        setValue("qualified", String(epose.qualified_count));
        setValue("epose-hash", epose.state_hash);
        setValue("qualification-ratio", interpolate(label("ratio", "{qualified} / {registered} qualified"), {
          qualified: epose.qualified_count,
          registered: epose.service_node_count
        }));
      } catch {
        hasEpose = false;
      }
    }

    if (hasEpose && rewardsResult.status === "fulfilled" && rewardsResult.value.ok) {
      try {
        const rewards = getRewardData(await rewardsResult.value.json(), epose);
        setValue("reward-qualified", String(rewards.qualified_count));
        setValue("reward-period", interpolate(label("rewardPeriod", "Source epoch {source} → payout epoch {payout}"), {
          source: rewards.epoch,
          payout: Math.floor(rewards.height / Number(config.epochLengthBlocks))
        }));
        hasRewards = true;
      } catch {
        // Never substitute current-epoch qualification or retain an old count.
      }
    }
    if (!hasRewards) {
      setValue("reward-qualified", emptyValue);
      setValue("reward-period", label("unavailable", "currently unavailable"));
    }

    if (!hasEpose) {
      setValue("service-nodes", emptyValue);
      setValue("qualified", emptyValue);
      setValue("epose-hash", emptyValue);
      setValue("qualification-ratio", label("eposeUnavailable", "EPoSE observer unavailable"));
    }

    if (!hasNetwork && !hasEpose) {
      throw new Error("Network status endpoints failed");
    }

    if (!hasNetwork) {
      setValue("height", emptyValue);
      setValue("sync", label("unavailable", "currently unavailable"));
      setValue("nettype", emptyValue);
      setValue("top-hash", emptyValue);
    }

    setValue("updated-at", interpolate(label("updated", "updated {time}"), {
      time: new Date().toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })
    }));
    const complete = hasNetwork && networkSynchronized && hasEpose && hasRewards && hasSupply;
    statusRoot.dataset.state = complete ? "ready" : "partial";
    setStatusMessage(complete ? "" : label("partial", "partial data"));
  } catch (error) {
    setValue("height", emptyValue);
    setValue("epoch", emptyValue);
    setValue("service-nodes", emptyValue);
    setValue("qualified", emptyValue);
    setValue("reward-qualified", emptyValue);
    setValue("reward-period", label("unavailable", "currently unavailable"));
    setValue("minted-supply", emptyValue);
    setValue("supply-share", label("unavailable", "currently unavailable"));
    setValue("sync", label("unavailable", "currently unavailable"));
    setValue("updated-at", label("unavailable", "currently unavailable"));
    setValue("top-hash", emptyValue);
    setValue("epose-hash", emptyValue);
    setValue("qualification-ratio", label("unavailable", "currently unavailable"));
    statusRoot.dataset.state = "error";
    setStatusMessage(label("unavailable", "currently unavailable"));
  } finally {
    window.clearTimeout(timeout);
  }
}

if (typeof window !== "undefined") {
  window.__QWC_NETWORK_STATUS_TEST__ = {
    getEposeData,
    getIdentityData,
    getOverviewData,
    getRewardData,
    getSupplyDisplay,
    isValidHash,
    isValidBlockHeight,
    loadNetworkStatus
  };

  if (!window.QWC_DISABLE_AUTO_STATUS) {
    if (document.readyState === "complete") {
      window.setTimeout(loadNetworkStatus, 0);
    } else {
      window.addEventListener("load", () => window.setTimeout(loadNetworkStatus, 0), { once: true });
    }
  }
}
