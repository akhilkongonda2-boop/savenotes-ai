import { DataTypes, Model } from "sequelize";
import { JOB_STATUSES, JobStatus } from "../constants";
import { sequelize } from "../sequelize";

export class Document extends Model {
  declare id: string;
  declare noteId: string;
  declare originalFilename: string;
  declare storageKey: string;
  declare mimeType: string;
  declare fileSize: number;
  declare pageCount: number | null;
  declare checksum: string | null;
  declare extractionStatus: JobStatus;
  declare createdAt: Date;
}

Document.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true
    },
    noteId: {
      type: DataTypes.UUID,
      allowNull: false
    },
    originalFilename: {
      type: DataTypes.STRING,
      allowNull: false
    },
    storageKey: {
      type: DataTypes.STRING,
      allowNull: false
    },
    mimeType: {
      type: DataTypes.STRING,
      allowNull: false
    },
    fileSize: {
      type: DataTypes.BIGINT,
      allowNull: false
    },
    pageCount: {
      type: DataTypes.INTEGER,
      allowNull: true
    },
    checksum: {
      type: DataTypes.STRING,
      allowNull: true
    },
    extractionStatus: {
      type: DataTypes.ENUM(...JOB_STATUSES),
      allowNull: false,
      defaultValue: "pending"
    }
  },
  {
    sequelize,
    tableName: "documents",
    underscored: true,
    updatedAt: false
  }
);
