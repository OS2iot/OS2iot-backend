import { Entity, Index, JoinColumn, ManyToOne, OneToMany } from "typeorm";
import { DbBaseEntity } from "@entities//base.entity";
import { DataTarget } from "@entities/data-target.entity";
import { Application } from "@entities/application.entity";
import { DataTargetConnectionConsumer } from "@entities/data-target-connection-consumer.entity";

@Entity("iot_device_payload_decoder_data_target_connection")
@Index(["dataTarget"])
@Index(["application"])
// @Index(["application", "dataTarget"], {unique: true})
export class DataTargetConnection extends DbBaseEntity {
  @OneToMany(() => DataTargetConnectionConsumer, consumer => consumer.connection)
  consumers: DataTargetConnectionConsumer[];

  @ManyToOne(() => DataTarget, { onDelete: "CASCADE" })
  @JoinColumn()
  dataTarget: DataTarget;

  @ManyToOne(() => Application, { onDelete: "CASCADE" })
  @JoinColumn()
  application: Application;
}
