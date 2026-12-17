import { DataTypes, Model } from "sequelize";
import { CONTENT_TYPES, ContentType, JOB_STATUSES, JobStatus } from "../constants";
import { sequelize } from "../sequelize";

export class Note extends Model {
  declare id: string;
  declare userId: string;
  declare title: string;
  declare content: string;
  declare contentType: ContentType;
  declare indexingStatus: JobStatus;
  declare tags: string[];
  declare createdAt: Date;
  declare updatedAt: Date;
}

Note.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true
    },
    userId: {
      type: DataTypes.UUID,
      allowNull: false
    },
    title: {
      type: DataTypes.STRING,
      allowNull: false
    },
    content: {
      type: DataTypes.TEXT,
      allowNull: false,
      defaultValue: ""
    },
    contentType: {
      type: DataTypes.ENUM(...CONTENT_TYPES),
      allowNull: false,
      defaultValue: "text"
    },
    indexingStatus: {
      type: DataTypes.ENUM(...JOB_STATUSES),
      allowNull: false,
      defaultValue: "pending"
    },
    tags: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: []
    }
  },
  {
    sequelize,
    tableName: "notes",
    underscored: true
  }
);
