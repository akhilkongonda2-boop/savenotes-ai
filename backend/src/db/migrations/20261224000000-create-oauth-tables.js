"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("oauth_clients", {
      client_id: {
        type: Sequelize.STRING(128),
        primaryKey: true,
        allowNull: false
      },
      client_name: {
        type: Sequelize.STRING(200),
        allowNull: false
      },
      redirect_uris: {
        type: Sequelize.JSONB,
        allowNull: false,
        defaultValue: []
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.fn("NOW")
      }
    });

    await queryInterface.createTable("oauth_codes", {
      code_hash: {
        type: Sequelize.STRING(64),
        primaryKey: true,
        allowNull: false
      },
      client_id: {
        type: Sequelize.STRING(128),
        allowNull: false,
        references: { model: "oauth_clients", key: "client_id" },
        onDelete: "CASCADE"
      },
      user_id: {
        type: Sequelize.UUID,
        allowNull: false,
        references: { model: "users", key: "id" },
        onDelete: "CASCADE"
      },
      redirect_uri: {
        type: Sequelize.TEXT,
        allowNull: false
      },
      code_challenge: {
        type: Sequelize.STRING(128),
        allowNull: false
      },
      scope: {
        type: Sequelize.STRING(255),
        allowNull: false,
        defaultValue: "mcp:tools"
      },
      expires_at: {
        type: Sequelize.DATE,
        allowNull: false
      },
      used: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.fn("NOW")
      }
    });

    await queryInterface.createTable("oauth_tokens", {
      token_hash: {
        type: Sequelize.STRING(64),
        primaryKey: true,
        allowNull: false
      },
      client_id: {
        type: Sequelize.STRING(128),
        allowNull: false,
        references: { model: "oauth_clients", key: "client_id" },
        onDelete: "CASCADE"
      },
      user_id: {
        type: Sequelize.UUID,
        allowNull: false,
        references: { model: "users", key: "id" },
        onDelete: "CASCADE"
      },
      scope: {
        type: Sequelize.STRING(255),
        allowNull: false,
        defaultValue: "mcp:tools"
      },
      expires_at: {
        type: Sequelize.DATE,
        allowNull: false
      },
      revoked: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.fn("NOW")
      }
    });

    await queryInterface.addIndex("oauth_tokens", ["user_id"]);
  },

  async down(queryInterface) {
    await queryInterface.dropTable("oauth_tokens");
    await queryInterface.dropTable("oauth_codes");
    await queryInterface.dropTable("oauth_clients");
  }
};
