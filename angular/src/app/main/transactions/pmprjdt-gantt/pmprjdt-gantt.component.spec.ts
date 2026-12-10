import { ComponentFixture, TestBed } from '@angular/core/testing';

import { PmprjdtGanttComponent } from './pmprjdt-gantt.component';

describe('PmprjdtGanttComponent', () => {
  let component: PmprjdtGanttComponent;
  let fixture: ComponentFixture<PmprjdtGanttComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [ PmprjdtGanttComponent ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(PmprjdtGanttComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
