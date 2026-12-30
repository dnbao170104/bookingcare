"use strict";

const TABLE_NAME = "Bookings";
const NEW_COLUMNS = ["paymentProvider", "paymentStatus", "transactionRef", "amount"];

module.exports = {
  up: async (queryInterface, Sequelize) => {
    const columns = await queryInterface.describeTable(TABLE_NAME);
    const addedColumns = [];
    if (!columns.paymentProvider) {
      await queryInterface.addColumn(TABLE_NAME, "paymentProvider", {
        type: Sequelize.STRING,
        allowNull: false,
        defaultValue: "NONE",
      });
      addedColumns.push("paymentProvider");
    }
    if (!columns.paymentStatus) {
      await queryInterface.addColumn(TABLE_NAME, "paymentStatus", {
        type: Sequelize.STRING,
        allowNull: false,
        defaultValue: "UNPAID",
      });
      addedColumns.push("paymentStatus");
    }
    if (!columns.transactionRef) {
      await queryInterface.addColumn(TABLE_NAME, "transactionRef", {
        type: Sequelize.STRING,
        allowNull: true,
      });
      addedColumns.push("transactionRef");
    }
    if (!columns.amount) {
      await queryInterface.addColumn(TABLE_NAME, "amount", {
        type: Sequelize.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0,
      });
      addedColumns.push("amount");
    }

    const backfills = [];
    if (addedColumns.includes("paymentProvider")) {
      backfills.push(
        `paymentProvider = CASE
          WHEN UPPER(COALESCE(paymentMethod, '')) IN ('VNPAY', 'MOMO', 'VIETQR')
            THEN UPPER(paymentMethod)
          ELSE 'NONE'
        END`,
      );
    }
    if (addedColumns.includes("paymentStatus")) {
      backfills.push(
        `paymentStatus = CASE
          WHEN depositStatus IN ('PAID', 'REFUNDED') THEN depositStatus
          WHEN depositStatus = 'REFUND_PENDING' THEN 'REFUND_PENDING'
          ELSE 'UNPAID'
        END`,
      );
    }
    if (addedColumns.includes("amount")) {
      backfills.push(
        `amount = CASE
          WHEN depositStatus IN ('PAID', 'REFUND_PENDING', 'REFUNDED')
            THEN COALESCE(depositAmount, consultationFee, 0)
          ELSE COALESCE(consultationFee, 0)
        END`,
      );
    }
    if (backfills.length) {
      await queryInterface.sequelize.query(
        `UPDATE \`${TABLE_NAME}\` SET ${backfills.join(", ")}`,
      );
    }
  },

  down: async (queryInterface) => {
    const columns = await queryInterface.describeTable(TABLE_NAME);
    for (const column of NEW_COLUMNS) {
      if (columns[column]) await queryInterface.removeColumn(TABLE_NAME, column);
    }
  },
};
