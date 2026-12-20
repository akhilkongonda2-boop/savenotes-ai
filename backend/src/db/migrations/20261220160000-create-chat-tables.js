"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("chat_sessions", {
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
      note_id: {
        type: Sequelize.UUID,
        allowNull: true,
        references: { model: "notes", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL"
      },
      title: {
        type: Sequelize.STRING(200),
        allowNull: false,
        defaultValue: "New chat"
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

    await queryInterface.addIndex("chat_sessions", ["user_id", "updated_at"]);

    await queryInterface.createTable("chat_messages", {
      id: {
        type: Sequelize.UUID,
        primaryKey: true,
        defaultValue: Sequelize.literal("gen_random_uuid()")
      },
      session_id: {
        type: Sequelize.UUID,
        allowNull: false,
        references: { model: "chat_sessions", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE"
      },
      role: {
        type: Sequelize.STRING(20),
        allowNull: false
      },
      content: {
        type: Sequelize.TEXT,
        allowNull: false
      },
      citations: {
        type: Sequelize.JSONB,
        allowNull: false,
        defaultValue: []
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

    await queryInterface.addIndex("chat_messages", ["session_id", "created_at"]);
  },

  async down(queryInterface) {
    await queryInterface.dropTable("chat_messages");
    await queryInterface.dropTable("chat_sessions");
  }
};
