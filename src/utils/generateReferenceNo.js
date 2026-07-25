const { randomInt } = require("crypto");

/** Unique, human-quotable reference: TXN<epoch-ms><4 random digits>. */
function generateReferenceNo() {
  return `TXN${Date.now()}${String(randomInt(0, 10000)).padStart(4, "0")}`;
}

module.exports = generateReferenceNo;
