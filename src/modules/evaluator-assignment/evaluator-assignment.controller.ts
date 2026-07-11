import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { EvaluatorAssignmentService } from './evaluator-assignment.service';

@ApiTags('evaluator-assignment')
@Controller('evaluator-assignment')
export class EvaluatorAssignmentController {
  constructor(
    private readonly evaluatorAssignmentService: EvaluatorAssignmentService,
  ) {}

  @Get('health')
  health(): string {
    return this.evaluatorAssignmentService.ping();
  }
}
