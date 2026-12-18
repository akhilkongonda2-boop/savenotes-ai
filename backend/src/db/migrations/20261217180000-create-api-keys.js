"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  // Long-lived API keys for non-browser clients (e.g. the MCP server).
  // Only a SHA-256 hash of each key is stored; the raw key is shown once at creation.
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("api_keys", {
      id: {
        type: Sequelize.UUID,
        primaryKey: true,
        defaultValue: Sequelize.literal("gen_random_uuid()")
      },
      user_id: {
        type: Sequelize.UUID,
        allowNull: false,
        references: { model: "users", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE"
      },
      name: {
        type: Sequelize.STRING,
        allowNull: false
      },
      key_hash: {
        type: Sequelize.STRING,
        allowNull: false,
        unique: true
      },
      last_used_at: {
        type: Sequelize.DATE,
        allowNull: true
      },
      revoked_at: {
        type: Sequelize.DATE,
        allowNull: true
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP")
      },
      updated_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP")
      }
    });

    await queryInterface.addIndex("api_keys", ["user_id"]);
  },

  async down(queryInterface) {
    await queryInterface.dropTable("api_keys");
  }
};
