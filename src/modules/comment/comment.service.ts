import { Injectable } from '@nestjs/common';
import { ServiceResponse } from '../../response';

@Injectable()
export class CommentService {
  // TODO: implement comment business logic
  ping(): ServiceResponse<string> {
    return ServiceResponse.ok('comment service is alive');
  }
}
