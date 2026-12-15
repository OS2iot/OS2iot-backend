import { forwardRef, Module } from "@nestjs/common";

import { DataTargetConnectionController } from "@admin-controller/data-target-connection.controller";
import { DataTargetModule } from "@modules/device-management/data-target.module";
import { IoTDeviceModule } from "@modules/device-management/iot-device.module";
import { PayloadDecoderModule } from "@modules/device-management/payload-decoder.module";
import { SharedModule } from "@modules/shared.module";
import { DataTargetConnectionService } from "@services/device-management/data-target-connection.service";
import { ApplicationModule } from "@modules/device-management/application.module";

@Module({
  imports: [
    SharedModule,
    forwardRef(() => IoTDeviceModule),
    forwardRef(() => DataTargetModule),
    forwardRef(() => PayloadDecoderModule),
    forwardRef(() => ApplicationModule),
  ],
  providers: [DataTargetConnectionService],
  exports: [DataTargetConnectionService],
  controllers: [DataTargetConnectionController],
})
export class IoTDevicePayloadDecoderDataTargetConnectionModule {}
