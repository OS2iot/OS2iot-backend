import { Column, Entity, ManyToOne, OneToMany, OneToOne, TableInheritance } from "typeorm";
import { DbBaseEntity } from "@entities/base.entity";
import { OpenDataDkDataset } from "@entities/open-data-dk-dataset.entity";
import { DataTargetType } from "@enum/data-target-type.enum";
import { Organization } from "@entities/organization.entity";
import { DataTargetConnection } from "@entities/data-target-connection.entity";

@Entity("data_target")
@TableInheritance({
  column: { type: "enum", name: "type", enum: DataTargetType },
})
export abstract class DataTarget extends DbBaseEntity {
  @Column("enum", {
    enum: DataTargetType,
  })
  type: DataTargetType;

  @Column()
  name: string;

  @Column({ nullable: true })
  lastMessageDate?: Date;

  @ManyToOne(_ => Organization, application => application.dataTargets, { onDelete: "CASCADE" })
  organization: Organization;

  @OneToMany(type => DataTargetConnection, c => c.dataTarget)
  connections: DataTargetConnection[];

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  @OneToOne(type => OpenDataDkDataset, o => o.dataTarget, {
    nullable: true,
    cascade: true,
  })
  openDataDkDataset: OpenDataDkDataset;
}
