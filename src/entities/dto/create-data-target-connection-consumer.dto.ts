import { IsBoolean, IsOptional } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";

export class CreateDataTargetConnectionConsumerDto {
  @ApiProperty({
    required: true,
    type: "array",
    items: {
      type: "number",
    },
  })
  iotDeviceIds: number[];

  @ApiProperty({ required: true })
  @IsOptional()
  payloadDecoderId?: number;

  @ApiProperty({ required: true })
  @IsBoolean()
  defaultConnection: boolean;

  @ApiProperty({ required: true })
  @IsOptional()
  connectionId?: number;
}
