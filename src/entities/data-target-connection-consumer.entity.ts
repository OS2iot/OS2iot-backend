import { Column, Entity, Index, JoinColumn, JoinTable, ManyToMany, ManyToOne } from "typeorm";
import { DbBaseEntity } from "@entities//base.entity";
import { IoTDevice } from "@entities/iot-device.entity";
import { PayloadDecoder } from "@entities/payload-decoder.entity";
import { DataTargetConnection } from "@entities/data-target-connection.entity";

@Entity("data_target_connection_consumer")
@Index(["connection"])
export class DataTargetConnectionConsumer extends DbBaseEntity {
  @ManyToMany(() => IoTDevice, iotdevice => iotdevice.connections)
  @JoinTable()
  iotDevices: IoTDevice[];

  @ManyToOne(() => PayloadDecoder, { nullable: true, onDelete: "RESTRICT" })
  @JoinColumn()
  payloadDecoder?: PayloadDecoder;

  @Column({ default: false })
  defaultConnection: boolean;

  @ManyToOne(() => DataTargetConnection, connection => connection.consumers, {
    onDelete: "CASCADE",
    orphanedRowAction: "delete",
  })
  @JoinColumn()
  connection: DataTargetConnection;
}
