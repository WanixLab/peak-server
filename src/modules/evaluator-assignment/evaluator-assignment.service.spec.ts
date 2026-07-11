import { Test, TestingModule } from '@nestjs/testing';
import { EvaluatorAssignmentService } from './evaluator-assignment.service';

describe('EvaluatorAssignmentService', () => {
  let service: EvaluatorAssignmentService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [EvaluatorAssignmentService],
    }).compile();

    service = module.get<EvaluatorAssignmentService>(
      EvaluatorAssignmentService,
    );
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
