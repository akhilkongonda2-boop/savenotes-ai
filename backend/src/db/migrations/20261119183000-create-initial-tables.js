"use strict";

const EMBEDDING_DIMENSION = 1536;
const JOB_STATUSES = ["pending", "processing", "completed", "failed"];
const CONTENT_TYPES = ["text", "markdown", "code_snippet", "document"];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.query("CREATE EXTENSION IF NOT EXISTS vector");

    await queryInterface.createTable("users", {
      id: {
        type: Sequelize.UUID,
        primaryKey: true,
        defaultValue: Sequelize.literal("gen_random_uuid()")
      },
      email: {
        type: Sequelize.STRING,
        allowNull: false,
        unique: true
      },
      password_hash: {
        type: Sequelize.STRING,
        allowNull: false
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

    await queryInterface.createTable("notes", {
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
      title: {
        type: Sequelize.STRING,
        allowNull: false
      },
      content: {
        type: Sequelize.TEXT,
        allowNull: false,
        defaultValue: ""
      },
      content_type: {
        type: Sequelize.ENUM(...CONTENT_TYPES),
        allowNull: false,
        defaultValue: "text"
      },
      indexing_status: {
        type: Sequelize.ENUM(...JOB_STATUSES),
        allowNull: false,
        defaultValue: "pending"
      },
      tags: {
        type: Sequelize.JSONB,
        allowNull: false,
        defaultValue: Sequelize.literal("'[]'::jsonb")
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

    await queryInterface.createTable("documents", {
      id: {
        type: Sequelize.UUID,
        primaryKey: true,
        defaultValue: Sequelize.literal("gen_random_uuid()")
      },
      note_id: {
        type: Sequelize.UUID,
        allowNull: false,
        references: { model: "notes", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE"
      },
      original_filename: {
        type: Sequelize.STRING,
        allowNull: false
      },
      storage_key: {
        type: Sequelize.STRING,
        allowNull: false
      },
      mime_type: {
        type: Sequelize.STRING,
        allowNull: false
      },
      file_size: {
        type: Sequelize.BIGINT,
        allowNull: false
      },
      page_count: {
        type: Sequelize.INTEGER,
        allowNull: true
      },
      checksum: {
        type: Sequelize.STRING,
        allowNull: true
      },
      extraction_status: {
        type: Sequelize.ENUM(...JOB_STATUSES),
        allowNull: false,
        defaultValue: "pending"
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP")
      }
    });

    await queryInterface.createTable("note_chunks", {
      id: {
        type: Sequelize.UUID,
        primaryKey: true,
        defaultValue: Sequelize.literal("gen_random_uuid()")
      },
      note_id: {
        type: Sequelize.UUID,
        allowNull: false,
        references: { model: "notes", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE"
      },
      chunk_index: {
        type: Sequelize.INTEGER,
        allowNull: false
      },
      chunk_text: {
        type: Sequelize.TEXT,
        allowNull: false
      },
      token_count: {
        type: Sequelize.INTEGER,
        allowNull: false
      },
      page_number: {
        type: Sequelize.INTEGER,
        allowNull: true
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP")
      }
    });

    await queryInterface.createTable("note_embeddings", {
      id: {
        type: Sequelize.UUID,
        primaryKey: true,
        defaultValue: Sequelize.literal("gen_random_uuid()")
      },
      chunk_id: {
        type: Sequelize.UUID,
        allowNull: false,
        unique: true,
        references: { model: "note_chunks", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE"
      },
      embedding: {
        type: `vector(${EMBEDDING_DIMENSION})`,
        allowNull: false
      },
      model_name: {
        type: Sequelize.STRING,
        allowNull: false
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP")
      }
    });

    await queryInterface.createTable("embedding_jobs", {
      id: {
        type: Sequelize.UUID,
        primaryKey: true,
        defaultValue: Sequelize.literal("gen_random_uuid()")
      },
      note_id: {
        type: Sequelize.UUID,
        allowNull: false,
        references: { model: "notes", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE"
      },
      status: {
        type: Sequelize.ENUM(...JOB_STATUSES),
        allowNull: false,
        defaultValue: "pending"
      },
      attempts: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0
      },
      max_attempts: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 3
      },
      next_retry_at: {
        type: Sequelize.DATE,
        allowNull: true
      },
      locked_at: {
        type: Sequelize.DATE,
        allowNull: true
      },
      last_error: {
        type: Sequelize.TEXT,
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

    await queryInterface.addIndex("notes", ["user_id"]);
    await queryInterface.addIndex("documents", ["note_id"]);
    await queryInterface.addIndex("note_chunks", ["note_id", "chunk_index"], {
      unique: true,
      name: "note_chunks_note_id_chunk_index_unique"
    });
    await queryInterface.addIndex("embedding_jobs", ["note_id"]);
    await queryInterface.addIndex("embedding_jobs", ["status"]);

    await queryInterface.sequelize.query(
      "CREATE INDEX note_embeddings_embedding_hnsw_idx ON note_embeddings USING hnsw (embedding vector_cosine_ops)"
    );
  },

  async down(queryInterface) {
    await queryInterface.dropTable("embedding_jobs");
    await queryInterface.dropTable("note_embeddings");
    await queryInterface.dropTable("note_chunks");
    await queryInterface.dropTable("documents");
    await queryInterface.dropTable("notes");
    await queryInterface.dropTable("users");

    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_embedding_jobs_status";');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_documents_extraction_status";');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_notes_indexing_status";');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_notes_content_type";');
  }
};
