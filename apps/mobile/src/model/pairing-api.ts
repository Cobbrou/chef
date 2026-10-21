import { livePairingApi, type PairingApi } from "./pairing";

function devPairingApi(): PairingApi {
  if (__DEV__ && process.env.EXPO_PUBLIC_CHEF_PAIRING_FIXTURES === "1") {
    const fixtures: typeof import("./pairing-fixtures") = require("./pairing-fixtures");

    return fixtures.fixturePairingApi(livePairingApi);
  }

  return livePairingApi;
}

export const pairingApi: PairingApi = devPairingApi();
