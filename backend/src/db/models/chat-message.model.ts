import { DataTypes, Model } from "sequelize";
import type { AskCitation } from "../../modules/ai/ai.schema";
import { sequelize } from "../sequelize";

export type ChatRole = "user" | "assistant";

export class ChatMessage extends Model {
  declare id: string;
  declare sessionId: string;
  declare role: ChatRole;
  declare content: string;
  declare citations: AskCitation[];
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
    }
  },
  {
    sequelize,
    tableName: "chat_messages",
    underscored: true
  }
);
