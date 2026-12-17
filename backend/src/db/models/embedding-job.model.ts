import { DataTypes, Model } from "sequelize";
import { JOB_STATUSES, JobStatus } from "../constants";
import { sequelize } from "../sequelize";

export class EmbeddingJob extends Model {
  declare id: string;
  declare noteId: string;
  declare status: JobStatus;
  declare attempts: number;
  declare maxAttempts: number;
  declare nextRetryAt: Date | null;
  declare lockedAt: Date | null;
  declare processingToken: string | null;
  declare lastError: string | null;
  declare createdAt: Date;
  declare updatedAt: Date;
}

EmbeddingJob.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true
    },
    noteId: {
      type: DataTypes.UUID,
      allowNull: false,
      unique: true
    },
    status: {
      type: DataTypes.ENUM(...JOB_STATUSES),
      allowNull: false,
      defaultValue: "pending"
    },
    attempts: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0
    },
    maxAttempts: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 3
    },
    nextRetryAt: {
      type: DataTypes.DATE,
      allowNull: true
    },
    lockedAt: {
      type: DataTypes.DATE,
      allowNull: true
    },
    processingToken: {
      type: DataTypes.UUID,
      allowNull: true
    },
    lastError: {
      type: DataTypes.TEXT,
      allowNull: true
    }
  },
  {
    sequelize,
    tableName: "embedding_jobs",
    underscored: true
  }
);
