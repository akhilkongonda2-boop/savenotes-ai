import { CreationOptional, DataTypes, InferAttributes, InferCreationAttributes, Model } from "sequelize";
import { sequelize } from "../sequelize";

export class OAuthClient extends Model<
  InferAttributes<OAuthClient>,
  InferCreationAttributes<OAuthClient>
> {
  declare clientId: string;
  declare clientName: string;
  declare redirectUris: string[];
  declare createdAt: CreationOptional<Date>;
}

OAuthClient.init(
  {
    clientId: {
      type: DataTypes.STRING(128),
      primaryKey: true,
      allowNull: false,
      field: "client_id"
    },
    clientName: {
      type: DataTypes.STRING(200),
      allowNull: false,
      field: "client_name"
    },
    redirectUris: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: [],
      field: "redirect_uris"
    },
    createdAt: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
      field: "created_at"
    }
  },
  {
    sequelize,
    tableName: "oauth_clients",
    timestamps: false
  }
);
