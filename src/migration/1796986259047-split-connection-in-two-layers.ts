import { MigrationInterface, QueryRunner } from "typeorm";
import { DataTargetConnection } from "@entities/data-target-connection.entity";
import { DataTargetConnectionConsumer } from "@entities/data-target-connection-consumer.entity";

type dbDataTargetConnection = DataTargetConnection & {
  payloadDecoderId: number;
  defaultConnection: boolean;
  applicationId: number | null;
  dataTargetId: number | null;
  createdById: number | null;
  updatedById: number | null;
};
class dbConsumer extends DataTargetConnectionConsumer {
  payloadDecoderId: number;
}
type deviceConnection = { iotDevicePayloadDecoderDataTargetConnectionId: number; iotDeviceId: number };
type dbConsumerRow = {
  id: number;
  connectionId: number;
  payloadDecoderId: number | null;
  defaultConnection: boolean;
  createdAt: Date;
  updatedAt: Date;
  createdById: number | null;
  updatedById: number | null;
};

export class SplitConnectionInTwoLayers1796986259047 implements MigrationInterface {
  name = "SplitConnectionInTwoLayers1796986259047";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "iot_device_payload_decoder_data_target_connection" DROP CONSTRAINT "FK_1ef58c35ae5562242966d483a16"`
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_1ef58c35ae5562242966d483a1"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_09cc34bf4e8ef65c385aad6590"`);
    await queryRunner.query(
      `CREATE TABLE "data_target_connection_consumer" ("id" SERIAL NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "defaultConnection" boolean NOT NULL DEFAULT false, "createdById" integer, "updatedById" integer, "payloadDecoderId" integer, "connectionId" integer, CONSTRAINT "PK_78afcf97c388018b49d3457817c" PRIMARY KEY ("id"))`
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_fb1efed26214774eb61d136894" ON "data_target_connection_consumer" ("connectionId") `
    );
    await queryRunner.query(
      `CREATE TABLE "data_target_connection_consumer_iot_devices_iot_device" ("dataTargetConnectionConsumerId" integer NOT NULL, "iotDeviceId" integer NOT NULL, CONSTRAINT "PK_1b726386a76affbd7a12d3b220a" PRIMARY KEY ("dataTargetConnectionConsumerId", "iotDeviceId"))`
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_1f3d4d018df5e8b528df540a44" ON "data_target_connection_consumer_iot_devices_iot_device" ("dataTargetConnectionConsumerId") `
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_fdf4fdbd69b8fac977a0fb9ba1" ON "data_target_connection_consumer_iot_devices_iot_device" ("iotDeviceId") `
    );

    const connections: dbDataTargetConnection[] = await queryRunner.query(
      `SELECT * FROM "iot_device_payload_decoder_data_target_connection" ORDER BY "id"`
    );
    const deviceConnections: deviceConnection[] = await queryRunner.query(
      `SELECT * FROM "iot_dev_pay_dec_dat_tar_con_iot_dev_iot_dev"`
    );

    const keptConnectionIds = new Map<string, number>();
    const mergedConnectionIds: number[] = [];

    for (const connection of connections) {
      const groupKey =
        connection.applicationId == null || connection.dataTargetId == null
          ? `id:${connection.id}`
          : `${connection.applicationId}:${connection.dataTargetId}`;
      if (keptConnectionIds.has(groupKey)) {
        mergedConnectionIds.push(connection.id);
      } else {
        keptConnectionIds.set(groupKey, connection.id);
      }

      const consumer = await queryRunner.query(
        `INSERT INTO "data_target_connection_consumer" ("defaultConnection", "payloadDecoderId", "connectionId", "createdAt", "updatedAt", "createdById", "updatedById") VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [
          connection.defaultConnection,
          connection.payloadDecoderId,
          keptConnectionIds.get(groupKey),
          connection.createdAt,
          connection.updatedAt,
          connection.createdById,
          connection.updatedById,
        ]
      );
      const deviceIds = deviceConnections
        .filter(dc => dc.iotDevicePayloadDecoderDataTargetConnectionId === connection.id)
        .map(c => c.iotDeviceId);

      const consumerId = consumer[0].id;

      for (const deviceId of deviceIds) {
        await queryRunner.query(
          `INSERT INTO "data_target_connection_consumer_iot_devices_iot_device" ("dataTargetConnectionConsumerId", "iotDeviceId") VALUES ($1, $2)`,
          [consumerId, deviceId]
        );
      }
    }

    if (mergedConnectionIds.length > 0) {
      await queryRunner.query(`DELETE FROM "iot_device_payload_decoder_data_target_connection" WHERE "id" = ANY($1)`, [
        mergedConnectionIds,
      ]);
    }

    await queryRunner.query(
      `ALTER TABLE "iot_device_payload_decoder_data_target_connection" DROP COLUMN "payloadDecoderId"`
    );
    await queryRunner.query(
      `ALTER TABLE "iot_device_payload_decoder_data_target_connection" DROP COLUMN "defaultConnection"`
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_e0b3787e3b4d0afeb81777c640" ON "iot_device_payload_decoder_data_target_connection" ("applicationId") `
    );
    await queryRunner.query(
      `ALTER TABLE "data_target_connection_consumer" ADD CONSTRAINT "FK_24946157778c5d567e190af135a" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`
    );
    await queryRunner.query(
      `ALTER TABLE "data_target_connection_consumer" ADD CONSTRAINT "FK_e3d6b0beb69be2ddc7828171d30" FOREIGN KEY ("updatedById") REFERENCES "user"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`
    );
    await queryRunner.query(
      `ALTER TABLE "data_target_connection_consumer" ADD CONSTRAINT "FK_9df512875dcfbc3c759020dfdef" FOREIGN KEY ("payloadDecoderId") REFERENCES "payload_decoder"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`
    );
    await queryRunner.query(
      `ALTER TABLE "data_target_connection_consumer" ADD CONSTRAINT "FK_fb1efed26214774eb61d1368942" FOREIGN KEY ("connectionId") REFERENCES "iot_device_payload_decoder_data_target_connection"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    );
    await queryRunner.query(
      `ALTER TABLE "data_target_connection_consumer_iot_devices_iot_device" ADD CONSTRAINT "FK_1f3d4d018df5e8b528df540a449" FOREIGN KEY ("dataTargetConnectionConsumerId") REFERENCES "data_target_connection_consumer"("id") ON DELETE CASCADE ON UPDATE CASCADE`
    );
    await queryRunner.query(
      `ALTER TABLE "data_target_connection_consumer_iot_devices_iot_device" ADD CONSTRAINT "FK_fdf4fdbd69b8fac977a0fb9ba17" FOREIGN KEY ("iotDeviceId") REFERENCES "iot_device"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "data_target_connection_consumer_iot_devices_iot_device" DROP CONSTRAINT "FK_fdf4fdbd69b8fac977a0fb9ba17"`
    );
    await queryRunner.query(
      `ALTER TABLE "data_target_connection_consumer_iot_devices_iot_device" DROP CONSTRAINT "FK_1f3d4d018df5e8b528df540a449"`
    );
    await queryRunner.query(
      `ALTER TABLE "data_target_connection_consumer" DROP CONSTRAINT "FK_fb1efed26214774eb61d1368942"`
    );
    await queryRunner.query(
      `ALTER TABLE "data_target_connection_consumer" DROP CONSTRAINT "FK_9df512875dcfbc3c759020dfdef"`
    );
    await queryRunner.query(
      `ALTER TABLE "data_target_connection_consumer" DROP CONSTRAINT "FK_e3d6b0beb69be2ddc7828171d30"`
    );
    await queryRunner.query(
      `ALTER TABLE "data_target_connection_consumer" DROP CONSTRAINT "FK_24946157778c5d567e190af135a"`
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_e0b3787e3b4d0afeb81777c640"`);
    await queryRunner.query(
      `ALTER TABLE "iot_device_payload_decoder_data_target_connection" ADD "defaultConnection" boolean NOT NULL DEFAULT false`
    );
    await queryRunner.query(
      `ALTER TABLE "iot_device_payload_decoder_data_target_connection" ADD "payloadDecoderId" integer`
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_fdf4fdbd69b8fac977a0fb9ba1"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_1f3d4d018df5e8b528df540a44"`);

    await queryRunner.query(`DELETE FROM "iot_dev_pay_dec_dat_tar_con_iot_dev_iot_dev"`);

    const consumers: dbConsumerRow[] = await queryRunner.query(
      `SELECT * FROM "data_target_connection_consumer" WHERE "connectionId" IS NOT NULL ORDER BY "connectionId", "id"`
    );
    const reusedConnectionIds = new Set<number>();

    for (const consumer of consumers) {
      let oldConnectionId: number;
      if (!reusedConnectionIds.has(consumer.connectionId)) {
        reusedConnectionIds.add(consumer.connectionId);
        oldConnectionId = consumer.connectionId;
        await queryRunner.query(
          `UPDATE "iot_device_payload_decoder_data_target_connection" SET "payloadDecoderId" = $1, "defaultConnection" = $2 WHERE "id" = $3`,
          [consumer.payloadDecoderId, consumer.defaultConnection, oldConnectionId]
        );
      } else {
        const inserted = await queryRunner.query(
          `INSERT INTO "iot_device_payload_decoder_data_target_connection" ("createdAt", "updatedAt", "createdById", "updatedById", "dataTargetId", "applicationId", "payloadDecoderId", "defaultConnection")
           SELECT $1, $2, $3, $4, "dataTargetId", "applicationId", $5, $6 FROM "iot_device_payload_decoder_data_target_connection" WHERE "id" = $7
           RETURNING "id"`,
          [
            consumer.createdAt,
            consumer.updatedAt,
            consumer.createdById,
            consumer.updatedById,
            consumer.payloadDecoderId,
            consumer.defaultConnection,
            consumer.connectionId,
          ]
        );
        oldConnectionId = inserted[0].id;
      }

      await queryRunner.query(
        `INSERT INTO "iot_dev_pay_dec_dat_tar_con_iot_dev_iot_dev" ("iotDevicePayloadDecoderDataTargetConnectionId", "iotDeviceId")
         SELECT $1, "iotDeviceId" FROM "data_target_connection_consumer_iot_devices_iot_device" WHERE "dataTargetConnectionConsumerId" = $2`,
        [oldConnectionId, consumer.id]
      );
    }

    await queryRunner.query(`DROP TABLE "data_target_connection_consumer_iot_devices_iot_device"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_fb1efed26214774eb61d136894"`);
    await queryRunner.query(`DROP TABLE "data_target_connection_consumer"`);
    await queryRunner.query(
      `CREATE INDEX "IDX_09cc34bf4e8ef65c385aad6590" ON "iot_device_payload_decoder_data_target_connection" ("applicationId", "defaultConnection") `
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_1ef58c35ae5562242966d483a1" ON "iot_device_payload_decoder_data_target_connection" ("payloadDecoderId") `
    );
    await queryRunner.query(
      `ALTER TABLE "iot_device_payload_decoder_data_target_connection" ADD CONSTRAINT "FK_1ef58c35ae5562242966d483a16" FOREIGN KEY ("payloadDecoderId") REFERENCES "payload_decoder"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`
    );
  }
}
