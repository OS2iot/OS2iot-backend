import { ApiProperty } from "@nestjs/swagger";
import { IsNumber, ValidateNested } from "class-validator";
import { CreateDataTargetConnectionConsumerDto } from "@dto/create-data-target-connection-consumer.dto";
import { Type } from "class-transformer";

export class CreateDataTargetConnectionDto {
  @ApiProperty({ required: true })
  @IsNumber()
  dataTargetId: number;

  @ApiProperty({ required: true })
  @IsNumber()
  applicationId: number;

  @ApiProperty({ required: true })
  @ValidateNested({ each: true })
  @Type(() => CreateDataTargetConnectionConsumerDto)
  consumers: CreateDataTargetConnectionConsumerDto[];
}
