import { DataTypes, Model } from "sequelize";
import type { AnswerStatus, AskCitation, ChatSourceType } from "../../modules/ai/ai.schema";
import { sequelize } from "../sequelize";

export type ChatRole = "user" | "assistant";

export class ChatMessage extends Model {
  declare id: string;
  declare sessionId: string;
  declare role: ChatRole;
  declare content: string;
  declare citations: AskCitation[];
  declare status: AnswerStatus | null;
  declare missing: string | null;
  declare sourceType: ChatSourceType;
  declare createdAt: Date;
  declare updatedAt: Date;
}

ChatMessage.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true
    },
    sessionId: {
      type: DataTypes.UUID,
      allowNull: false
    },
    role: {
      type: DataTypes.STRING(20),
      allowNull: false
    },
    content: {
      type: DataTypes.TEXT,
      allowNull: false
    },
    citations: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: []
    },
    status: {
      type: DataTypes.STRING(20),
      allowNull: true
    },
    missing: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    sourceType: {
      type: DataTypes.STRING(20),
      allowNull: false,
      defaultValue: "notes"
    }
  },
  {
    sequelize,
    tableName: "chat_messages",
    underscored: true
  }
);
