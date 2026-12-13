import { ComponentFixture, TestBed } from '@angular/core/testing';

import { InsertInSpreadsheetDialogComponent } from './insert-in-spreadsheet-dialog.component';

describe('InsertInSpreadsheetDialogComponent', () => {
  let component: InsertInSpreadsheetDialogComponent;
  let fixture: ComponentFixture<InsertInSpreadsheetDialogComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [ InsertInSpreadsheetDialogComponent ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(InsertInSpreadsheetDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
